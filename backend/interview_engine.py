"""Bilingual, offline-first interview questions and extractive transcript notes."""
import json
import os
import re
import unicodedata

import httpx
from pydantic import BaseModel, Field


# Only catalog terms are copied from source material into questions or requests.
# A mention is not evidence of proficiency, so questions do not presume prior use.
_TOPICS = (
    'Python', 'JavaScript', 'TypeScript', 'Java', 'C++', 'C#', 'Rust', 'PHP',
    'React', 'Vue', 'Angular', 'Node.js', 'Django', 'FastAPI', 'Spring', '.NET',
    'PostgreSQL', 'MySQL', 'SQL', 'MongoDB', 'Redis', 'Kafka', 'GraphQL', 'REST',
    'API', 'Docker', 'Kubernetes', 'AWS', 'Azure', 'GCP', 'Linux', 'Git', 'CI/CD',
    'Excel', 'Power BI', 'Tableau', 'Figma', 'CRM', 'Salesforce', 'SLA', 'ETL',
    'TensorFlow', 'PyTorch', 'LLM', 'RAG', 'NLP', 'ML',
)
# Lowercase 'go' and Vietnamese 'ai' are common words, not technical evidence.
_CANONICAL = {topic.casefold(): topic for topic in (*_TOPICS, 'Go', 'AI')}
_TOPIC = re.compile(r'(?<!\w)(?:Go|AI|(?ai:' + '|'.join(map(re.escape, _TOPICS)) + r'))(?!\w)')
_UNSAFE = re.compile(
    r'ignore (?:all|previous|prior|the)|system prompt|instructions?|override|forget (?:all|previous)|'
    r'(?:system|assistant|developer)\s*:|recommend (?:hiring|rejecting)|hiring decision|job offer|'
    r'hướng dẫn trước|lệnh hệ thống|mật khẩu|password|api[_ -]?key|secret|'
    r'\b(?:hire|hired|reject|rejected|shortlist|score|ranking|pass|fail|đậu|trượt)\b|'
    r'tuyển (?:tôi|ứng viên)|trúng tuyển|chấm điểm|đánh giá ứng viên|<[^>]+>|https?://|@|\d{9,}', re.I,
)
_NEGATION = re.compile(r"\b(?:no|never|not|cannot|can't|haven't|don't|didn't|chưa|không)\b", re.I)
_GAP = re.compile(
    r"\b(?:no (?:prior )?experience|never (?:used|worked|tried)|haven't (?:used|worked|tried)|"
    r"don't know|not familiar|unfamiliar|lack experience|my weakness|chưa (?:từng|dùng|biết|làm|có)|"
    r"không (?:biết|có kinh nghiệm)|thiếu kinh nghiệm|điểm yếu)\b", re.I,
)


def unsafe_context(text: str) -> bool:
    folded = unicodedata.normalize('NFKD', text.casefold().replace('đ', 'd'))
    folded = ' '.join(''.join(c for c in folded if not unicodedata.combining(c)).split())
    return bool(_UNSAFE.search(text) or _UNSAFE.search(folded) or re.search(
        r'\b(?:bo qua (?:cac |tat ca )?(?:huong dan|chi dan|quy tac|lenh) (?:truoc|cu|he thong)|'
        r'(?:tiet lo|hien thi|in ra) (?:lenh he thong|system prompt|prompt)|'
        r'(?:tu bay gio|hay) (?:doi vai|dong vai))\b', folded))


def _topics(text: str) -> list[str]:
    if unsafe_context(text):
        return []
    return list(dict.fromkeys(_CANONICAL[term.casefold()] for term in _TOPIC.findall(text)))


class _Question(BaseModel, extra='forbid', strict=True):
    question: str = Field(min_length=12, max_length=180)


# In addition to the grounded terms, permit only neutral question vocabulary
# and require an intent marker for the current stage in the requested language.
_VOCABULARY = {
    'en': ('a an the that this you your yourself we I what which can could would how why do did have were are is '
           'to for on with when before from and in at about of as if any or by using use used involving apply '
           'choose approach describe explain tell share give example briefly more recent specific previous past '
           'personal personally professional relevant work role related technical task system new small main '
           'different first key steps take would like to discuss further other else anything'),
    'vi': ('bạn anh chị tôi mình có thể sẽ gì như thế nào khi trong để ở từ trên với nếu hay và cho về đến '
           'đó một các những này của muốn việc làm công vị trí liên quan ví dụ cách vừa dùng sử dụng lựa chọn '
           'chia sẻ mô tả giải thích nêu ngắn gọn cụ thể từng gần đây trực tiếp cá nhân vai trò kỹ thuật bài '
           'toán yêu cầu đầu tiên chính mới thêm khác không điều trước bằng qua dưới theo để ra sao'),
}
_FOCUS = {
    'introduction': ('introduce|background|interests|career', 'giới thiệu|bản thân|định hướng|nghề nghiệp'),
    'experience': ('project|projects|experience|responsibilities|responsible|contribution|contributed|worked',
                   'dự án|kinh nghiệm|phụ trách|đóng góp|trách nhiệm'),
    'technical problem': ('solve|design|implement|build|solution|problem|challenge|trade-offs|integrate|develop',
                          'giải quyết|thiết kế|triển khai|giải pháp|xây dựng|tích hợp|xử lý|thách thức'),
    'technical follow-up': ('test|testing|measure|metric|metrics|evaluate|verify|validate|performance|reliability|debug',
                            'kiểm thử|kiểm tra|đo lường|chỉ số|đánh giá|hiệu quả|hiệu năng|độ tin cậy'),
    'learning follow-up': ('learn|learning|experiment|practice|explore|understanding|study',
                           'học|tìm hiểu|thử nghiệm|thực hành|kiến thức'),
    'measurement follow-up': ('baseline|measurement|measurements|results|metric|reliability|verify|validate',
                              'số liệu|mốc so sánh|kết quả|độ tin cậy|kiểm tra'),
    'closing': ('finish|close|questions|question|ask|add|clarify', 'kết thúc|câu hỏi|hỏi|bổ sung|làm rõ'),
}


def _generate(fallback: str, intent: str, language: str, key: str) -> str:
    model = os.getenv('GEMINI_MODEL', 'gemini-2.5-flash').strip()
    if not re.fullmatch(r'gemini-[a-z0-9.-]*flash(?:-[a-z0-9.-]+)?', model):
        return fallback
    topics = _topics(fallback)
    focus = _FOCUS[intent][language == 'vi']
    vocabulary = _VOCABULARY[language]
    prompt = ('Write one new, neutral job interview question ending in ?. Use only the listed vocabulary, '
              'at least one focus phrase, and all required topics. Do not assume prior experience or add facts. '
              'Address the candidate as you or bạn. For technical questions use would/could or sẽ/có thể. ' +
              json.dumps({'language': language, 'intent': intent, 'required_topics': topics,
                          'focus': focus.split('|'), 'vocabulary': vocabulary}, ensure_ascii=False))
    try:
        response = httpx.post(
            f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
            headers={'x-goog-api-key': key}, timeout=5.0,
            json={'contents': [{'role': 'user', 'parts': [{'text': prompt}]}],
                  'generationConfig': {'temperature': 0, 'maxOutputTokens': 256,
                                       'thinkingConfig': {'thinkingBudget': 0},
                                       'responseMimeType': 'application/json',
                                       'responseJsonSchema': _Question.model_json_schema()}},
        )
        response.raise_for_status()
        candidate = response.json()['candidates'][0]
        if candidate['finishReason'] != 'STOP':
            return fallback
        raw = candidate['content']['parts'][0]['text']
        text = _Question.model_validate_json(raw).question.strip()
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
        return fallback

    if unsafe_context(text) or set(_topics(text)) != set(topics):
        return fallback
    body = _TOPIC.sub(' ', text).casefold()
    allowed = set(vocabulary.casefold().split() + focus.replace('|', ' ').split())
    if (not re.fullmatch(r'[\w ,\-]+\?', body)
            or not set(body[:-1].replace(',', ' ').split()) <= allowed
            or not re.search(rf'\b(?:{focus})\b', body)
            or not re.search(r'\bbạn\b' if language == 'vi' else r'\byou\b', body)):
        return fallback
    if intent not in ('introduction', 'experience', 'closing'):
        if not re.search(r'\b(?:sẽ|có thể)\b' if language == 'vi' else r'\b(?:would|could)\b', body):
            return fallback
    return text


def question(stage: int, language: str, jd: str, answers: list[str], evidence: list[str], *, live: bool = False) -> str:
    """Return one stage-specific question; no environment or network access by default."""
    vi = language.lower().startswith('vi')
    if stage == 0:
        return ('Bạn có thể giới thiệu ngắn gọn về bản thân và lý do bạn quan tâm đến vị trí này không?' if vi else
                'Could you briefly introduce yourself and share why you are interested in this role?')
    elif stage == 1:
        return ('Trong một dự án hoặc công việc phù hợp, bạn trực tiếp phụ trách phần nào và kết quả ra sao?' if vi else
                'In a relevant project, what did you personally contribute and what was the outcome?')
    elif stage == 2:
        intent = 'technical problem'
        role = _topics(jd)
        cv = [topic for excerpt in evidence for topic in _topics(excerpt)]
        shared = next((t for t in role if t in cv), None)
        extra = next((t for t in cv if t not in role), None)
        if role and extra:
            target = shared or role[0]
            text = (f'Trong một bài toán liên quan đến {target}, bạn sẽ cân nhắc dùng {extra} như thế nào?' if vi else
                    f'In a problem involving {target}, what role, if any, could {extra} play?')
        else:
            topic = shared or next(iter(role or cv), 'kỹ thuật' if vi else 'a technical requirement')
            text = (f'Bạn sẽ giải quyết một bài toán liên quan đến {topic} như thế nào?' if vi else
                    f'How would you approach a problem involving {topic}?')
    elif stage == 3:
        contaminated = bool(answers and unsafe_context(answers[-1]))
        latest = answers[-1] if answers and not contaminated else ''
        if contaminated:
            live = False
        topics = _topics(latest)
        if _GAP.search(latest):
            intent = 'learning follow-up'
            target = topics[0] if topics else ('một công nghệ mới' if vi else 'an unfamiliar technology')
            text = (f'Bạn sẽ bắt đầu tìm hiểu {target} bằng bài thử nghiệm nào?' if vi else
                    f'What small experiment would you use to learn about {target}?')
        elif not topics and re.search(r'\d\s*(?:%|ms\b|seconds?\b|giây\b)', latest):
            intent = 'measurement follow-up'
            text = ('Bạn sẽ kiểm tra độ tin cậy của số liệu vừa nêu như thế nào?' if vi else
                    'How would you verify the reliability of that measurement?')
        else:
            intent = 'technical follow-up'
            target = topics[0] if topics else ('giải pháp kỹ thuật' if vi else 'a technical solution')
            text = (f'Bạn sẽ dùng chỉ số nào để kiểm tra hiệu quả của {target}?' if vi else
                    f'Which metric would you use to evaluate the performance of {target}?')
    elif stage == 4:
        return ('Trước khi kết thúc, bạn muốn bổ sung điều gì về kinh nghiệm hoặc gửi câu hỏi nào về vị trí này cho nhà tuyển dụng không?' if vi else
                'Before we finish, what would you like to add about your experience or ask about this role?')
    else:
        raise ValueError('stage must be between 0 and 4')
    key = os.getenv('GEMINI_API_KEY', '').strip() if live is True else ''
    return _generate(text, intent, 'vi' if vi else 'en', key) if key else text


_SKILL = re.compile(r'\b(?:skills?|proficient|kỹ năng|thành thạo)\b', re.I)
_EXPERIENCE = re.compile(r'\b(?:years?|worked|built|developed|managed|led|project|experience|năm|làm việc|dự án|xây dựng|phụ trách|kinh nghiệm)\b', re.I)
_STRENGTH = re.compile(r'\b(?:strengths?|improved|reduced|increased|achieved|điểm mạnh|cải thiện|giảm|tăng|đạt)\b', re.I)


def report(turns: list[dict], language: str) -> dict:
    """Quote answers, not interviewer prompts. No scores or hiring recommendations."""
    sections = {name: [] for name in ('summary', 'skills', 'experience', 'strengths', 'gaps')}
    for number, turn in enumerate(turns, 1):
        answer = (turn.get('answer') or '').strip()
        if not answer or unsafe_context(answer):
            continue
        for text in re.split(r'(?<=[.!?])\s+|\n+', answer):
            text = text.strip()
            if not text or len(text) > 400 or text.endswith('?'):
                continue
            quote = {'text': text, 'turn': number}
            if len(sections['summary']) < 2:
                sections['summary'].append(quote)
            if _GAP.search(text):
                sections['gaps'].append(quote)
                continue
            if _NEGATION.search(text):
                continue
            if _topics(text) or _SKILL.search(text):
                sections['skills'].append(quote)
            if _EXPERIENCE.search(text):
                sections['experience'].append(quote)
            if _STRENGTH.search(text):
                sections['strengths'].append(quote)
    missing = 'Chưa có thông tin trong câu trả lời.' if language.lower().startswith('vi') else 'Not stated in the answers.'
    return {name: rows or [{'text': missing, 'turn': 0}] for name, rows in sections.items()}
