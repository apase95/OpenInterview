"""Bounded retrieval for synthetic CVs only. Redaction does not anonymize real CVs."""
import json
import math
import os
import re
import textwrap
from threading import Lock

import httpx
import psycopg
import pymupdf

from backend.interview_engine import unsafe_context


MAX_PDF_BYTES = 1024 * 1024
MAX_PAGES = 5
MAX_CHUNKS = 6
CHUNK_SIZE = 600
_MODEL = 'models/gemini-embedding-001'
_PDF_LOCK = Lock()  # PyMuPDF must not be called concurrently by request threads.
_PRIVATE = re.compile(
    r'@|https?://|www\.|(?:\d[ .()+-]*){8,}|'
    r'\b(?:address|date of birth|dob|passport|ssn|cccd|cmnd|địa chỉ|ngày sinh|họ (?:và )?tên|full name)\b|'
    r'^(?:name|phone|email|gender|nationality|tên|điện thoại|giới tính|quốc tịch)\s*:',
    re.IGNORECASE,
)


def _minimize(text: str) -> str:
    lines = (' '.join(line.split()) for line in text.replace('\x00', '').splitlines())
    return '\n'.join(line for line in lines if line and not _PRIVATE.search(line))


def extract_pdf(data: bytes) -> str:
    """Extract text only; reject encrypted, malformed, oversized or unusable PDFs."""
    if len(data) > MAX_PDF_BYTES or not data.startswith(b'%PDF-'):
        raise ValueError('Invalid or oversized PDF')
    try:
        with _PDF_LOCK, pymupdf.open(stream=data, filetype='pdf') as pdf:
            if not pdf.is_pdf or pdf.needs_pass or not 1 <= pdf.page_count <= MAX_PAGES:
                raise ValueError
            text = _minimize('\n'.join(page.get_text('text') for page in pdf))
    except (RuntimeError, ValueError, pymupdf.mupdf.FzErrorBase):
        raise ValueError('Invalid PDF or page limit exceeded') from None
    if not text:
        raise ValueError('No usable PDF text')
    return text[:MAX_CHUNKS * CHUNK_SIZE]


def _chunks(cv: str) -> list[str]:
    lines = _minimize(cv)[:MAX_CHUNKS * CHUNK_SIZE].splitlines()
    blocked = {i for i, line in enumerate(lines) if unsafe_context(line)}
    # PDF extraction can wrap a directive onto two otherwise harmless lines.
    for i, (left, right) in enumerate(zip(lines, lines[1:])):
        if not unsafe_context(left) and not unsafe_context(right) and unsafe_context(left + ' ' + right):
            blocked.update((i, i + 1))
    lines = [line for i, line in enumerate(lines) if i not in blocked]
    group = max(1, math.ceil(len(lines) / MAX_CHUNKS))
    chunks = []
    for start in range(0, len(lines), group):
        section = ' '.join(lines[start:start + group])
        chunks.extend(textwrap.wrap(section, CHUNK_SIZE, break_on_hyphens=False))
    return chunks[:MAX_CHUNKS]


def _embed(key: str, documents: list[str], query: str) -> list[str]:
    requests = [
        {'model': _MODEL, 'content': {'parts': [{'text': text}]},
         'taskType': 'RETRIEVAL_DOCUMENT' if i < len(documents) else 'RETRIEVAL_QUERY',
         'outputDimensionality': 768}
        for i, text in enumerate([*documents, query])
    ]
    response = httpx.post(f'https://generativelanguage.googleapis.com/v1beta/{_MODEL}:batchEmbedContents',
                          headers={'x-goog-api-key': key}, json={'requests': requests}, timeout=5)
    if response.status_code != 200:
        raise ValueError('Embedding unavailable')
    embeddings = response.json()['embeddings']
    if not isinstance(embeddings, list) or len(embeddings) != len(requests):
        raise ValueError('Incomplete embedding batch')
    vectors = []
    for embedding in embeddings:
        values = embedding['values']
        if (not isinstance(values, list) or len(values) != 768 or not any(values)
                or not all(type(v) in (int, float) and math.isfinite(v) for v in values)):
            raise ValueError('Invalid embedding')
        vectors.append(json.dumps(values))
    return vectors


def _nearest(c, room_id: str, chunks: list[str], query: str, key: str) -> list[str]:
    # A nested psycopg transaction is a savepoint in the caller's interview transaction.
    with c.transaction():
        rows = c.execute('SELECT position FROM web_cv_vectors WHERE room_id=%s ORDER BY position',
                         (room_id,)).fetchall()
        if rows and [r['position'] for r in rows] != list(range(len(chunks))):
            raise ValueError('Incomplete room vector cache')
        vectors = _embed(key, [] if rows else chunks, query)
        for position, vector in enumerate(vectors[:-1]):
            c.execute('''INSERT INTO web_cv_vectors(room_id,position,embedding) VALUES (%s,%s,%s::vector)
                         ON CONFLICT (room_id,position) DO NOTHING''', (room_id, position, vector))
        matches = c.execute('''SELECT position FROM web_cv_vectors WHERE room_id=%s
                               ORDER BY embedding <=> %s::vector, position LIMIT 3''',
                            (room_id, vectors[-1])).fetchall()
        return [chunks[row['position']] for row in matches]


_COMMON = set('and the for with from how what have build built using into phát triển xây dựng bằng với cho '
              'của một các những trong tới trên vào dùng vận hành đánh giá khả năng hệ thống ứng dụng'.split())


def terms(text):
    return {word for word in re.findall(r'\w+', text.casefold()) if len(word) >= 3 and word not in _COMMON}


def retrieve(c, room_id: str, cv: str, query: str, *, live: bool = False) -> list[str]:
    """Caller authorizes live synthetic inputs and binds an immutable CV to each room."""
    chunks = [chunk for chunk in _chunks(cv) if not unsafe_context(chunk)]
    query = _minimize(query)[:CHUNK_SIZE]
    if not chunks or not query or unsafe_context(query):
        return []
    key = os.getenv('GEMINI_API_KEY', '').strip() if live else ''
    if key and c is not None and room_id:
        try:
            return _nearest(c, room_id, chunks, query, key)
        except (httpx.HTTPError, psycopg.Error, ValueError, TypeError, KeyError, IndexError, OverflowError):
            # Never retry, log provider responses, or expose errors to the interview.
            pass
    words = terms(query)
    scored = [(len(words & terms(chunk)), chunk) for chunk in chunks]
    return [chunk for score, chunk in sorted(scored, key=lambda item: -item[0]) if score][:3]
