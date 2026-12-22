"""Synthetic in-memory PDFs, stubbed Gemini and psycopg dict rows only."""
import os
import unittest
from unittest.mock import MagicMock, patch

import httpx
import psycopg
import pymupdf

from backend.interview_rag import MAX_PDF_BYTES, extract_pdf, retrieve


def pdf_bytes(text='', pages=1, **options):
    with pymupdf.open() as doc:
        for _ in range(pages):
            page = doc.new_page()
            if text:
                page.insert_text((50, 50), text)
        return doc.tobytes(**options)


class ExtractPdfTests(unittest.TestCase):
    def test_text_only_without_contacts(self):
        data = pdf_bytes('Python\nsyn@example.com\n+84 912 345 678\nAddress: example\nSQL')
        self.assertEqual(extract_pdf(data), 'Python\nSQL')
        self.assertEqual(extract_pdf(pdf_bytes('SQL', 5)).splitlines(), ['SQL'] * 5)

    def test_rejects_invalid_empty_encrypted_and_long_documents(self):
        encrypted = pdf_bytes('SQL', encryption=pymupdf.PDF_ENCRYPT_AES_256,
                              owner_pw='synthetic', user_pw='synthetic')
        for data in (b'', b'not PDF', b'%PDF-broken', pdf_bytes(), encrypted, pdf_bytes('SQL', 6)):
            with self.subTest(size=len(data)), self.assertRaises(ValueError):
                extract_pdf(data)
        with patch('backend.interview_rag.pymupdf.open') as parser, self.assertRaises(ValueError):
            extract_pdf(b'%PDF-' + b'x' * MAX_PDF_BYTES)
        parser.assert_not_called()


def response(count, status=200):
    return httpx.Response(status, request=httpx.Request('POST', 'https://example.com'),
                          json={'embeddings': [{'values': [1.0] * 768}] * count})


@patch.dict(os.environ, {'GEMINI_API_KEY': 'synthetic-key'})
@patch('backend.interview_rag.httpx.post')
class RetrieveTests(unittest.TestCase):
    cv = 'Python\nSQL\nQueues\nPython SQL\nsyn@example.com\n+84 912 345 678'
    offline = ['Python SQL', 'Python', 'SQL']

    def test_offline_ranking_and_no_unnecessary_calls(self, post):
        c = MagicMock()
        self.assertEqual(retrieve(c, 'syn_room', self.cv, 'python SQL'), self.offline)
        self.assertEqual(retrieve(c, 'syn_room', '', 'python', live=True), [])
        self.assertEqual(retrieve(c, 'syn_room', self.cv, 'syn@example.com', live=True), [])
        del os.environ['GEMINI_API_KEY']
        self.assertEqual(retrieve(c, 'syn_room', self.cv, 'python SQL', live=True), self.offline)
        self.assertEqual(c.mock_calls, [])
        post.assert_not_called()

    def test_single_batch_vector_ranking_and_room_cache(self, post):
        c = MagicMock()
        positions = [{'position': i} for i in range(4)]
        ranked = [positions[i] for i in (2, 1, 3)]
        c.execute.return_value.fetchall.side_effect = [[], ranked, positions, ranked]
        post.side_effect = [response(5), response(1)]
        for _ in range(2):
            self.assertEqual(retrieve(c, 'syn_room', self.cv, 'python\nsyn@example.com', live=True),
                             ['Queues', 'SQL', 'Python SQL'])
        self.assertEqual(post.call_count, 2)
        first, second = post.call_args_list
        self.assertIn(':batchEmbedContents', first.args[0])
        self.assertNotIn('synthetic-key', first.args[0])
        self.assertEqual(first.kwargs['headers']['x-goog-api-key'], 'synthetic-key')
        batch = first.kwargs['json']['requests']
        self.assertEqual([r['content']['parts'][0]['text'] for r in batch],
                         ['Python', 'SQL', 'Queues', 'Python SQL', 'python'])
        self.assertTrue(all(r['outputDimensionality'] == 768 for r in batch))
        self.assertEqual(batch[-1]['taskType'], 'RETRIEVAL_QUERY')
        self.assertEqual(second.kwargs['json']['requests'], batch[-1:])
        statements = [call.args for call in c.execute.call_args_list]
        self.assertEqual(sum('INSERT' in sql for sql, _ in statements), 4)
        self.assertNotIn('Python', repr(statements))
        self.assertTrue(all(params[0] == 'syn_room' for _, params in statements))
        sql = statements[-1][0]
        self.assertIn('WHERE room_id=%s', sql)
        self.assertIn('embedding <=> %s::vector', sql)
        self.assertIn('LIMIT 3', sql)

    def test_bounded_batch_and_no_retry_on_quota_error(self, post):
        c = MagicMock()
        c.execute.return_value.fetchall.return_value = []
        post.return_value = response(0, status=429)
        cv = 'a' * 5000
        result = retrieve(c, 'syn_room', cv, 'b' * 1000, live=True)
        self.assertEqual(result, retrieve(None, 'syn_room', cv, 'b' * 1000))
        post.assert_called_once()
        batch = post.call_args.kwargs['json']['requests']
        self.assertEqual(len(batch), 7)
        self.assertTrue(all(len(r['content']['parts'][0]['text']) <= 600 for r in batch))
        self.assertEqual(c.execute.call_count, 1)

    def test_bad_embedding_never_writes_partial_cache(self, post):
        c = MagicMock()
        c.execute.return_value.fetchall.return_value = []
        post.return_value = response(5)
        post.return_value.json = lambda: {'embeddings': [{'values': [1] * 768}] * 4 + [{'values': [0]}]}
        self.assertEqual(retrieve(c, 'syn_room', self.cv, 'Python SQL', live=True), self.offline)
        post.assert_called_once()
        self.assertEqual(c.execute.call_count, 1)

    def test_missing_vector_table_rolls_back_savepoint_before_fallback(self, post):
        c = MagicMock()
        c.execute.side_effect = psycopg.errors.UndefinedTable('unavailable')
        self.assertEqual(retrieve(c, 'syn_room', self.cv, 'Python SQL', live=True), self.offline)
        self.assertIs(c.transaction.return_value.__exit__.call_args.args[0], psycopg.errors.UndefinedTable)
        post.assert_not_called()
