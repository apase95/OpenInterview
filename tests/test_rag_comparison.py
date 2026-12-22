"""Offline ablation: same fictional JD, with and without retrieved evidence."""
import unittest

from backend.interview_engine import question
from backend.interview_rag import retrieve

JD = 'Build and evaluate RAG applications.'
CASES = {
    'PyTorch': 'Fictional project: built a PyTorch classifier for RAG.',
    'FastAPI': 'Fictional project: shipped a FastAPI endpoint for RAG.',
    'SQL': 'Fictional project: used SQL to label RAG search results.',
}


def compare():
    baseline = question(2, 'en', JD, [], [])
    return baseline, [(topic, cv, question(2, 'en', JD, [], retrieve(None, '', cv, JD)))
                      for topic, cv in CASES.items()]


class RAGComparison(unittest.TestCase):
    def test_context_changes_the_question_without_inventing_topics(self):
        baseline, rows = compare()
        for topic, cv, grounded in rows:
            with self.subTest(topic=topic):
                self.assertNotIn(topic, baseline)
                self.assertIn(topic, cv)
                self.assertIn(topic, grounded)
                self.assertIn('RAG', grounded)
        self.assertEqual(question(2, 'en', JD, [], retrieve(None, '', '', JD)), baseline)


if __name__ == '__main__':
    baseline, rows = compare()
    print('JD only:', baseline)
    for _, evidence, grounded in rows:
        print(f'{evidence}\n  {grounded}')
    unittest.main()
