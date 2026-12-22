"""Exercise the FastAPI routes with the disposable PostgreSQL in verify_auth.py."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient

from backend import auth, interview_rag
from backend.api import app


def verify(settings, hr_token):
    def login(token):
        client = TestClient(app, base_url=settings.origin)
        client.cookies.set(settings.cookie, token)
        client.headers.update({'origin': settings.origin, 'x-csrf-token': settings.digest('csrf', token)})
        return client

    hr = login(hr_token)
    auth.store.login(settings, dict(sub='viewer', email='viewer@example.test'), 'viewer', '')
    candidate = login('viewer')
    auth.store.login(settings, dict(sub='operator', email='operator@example.test'), 'operator', '')
    operator = login('operator')
    uid = auth.store.session(settings, 'operator')['id']
    with auth.connect() as c:
        c.execute('''INSERT INTO web_access_grants(id,account_id,permission,granted_by,confirmed_at)
                     VALUES (%s,%s,'admin',%s,now())''', (uuid4(), uid, uid))
    path = '/workspace/interviews'
    draft = dict(title='AI Engineer', role_id='ai', campaign_id='scope-one', email='viewer@example.test',
                 jd='Python and PostgreSQL', language='en', cv='Built Python APIs.', synthetic=True)
    assert hr.post(path, json=draft, headers={'origin': 'https://invalid.test'}).status_code == 403
    assert hr.post(path, json={**draft, 'campaign_id': 'scope-two'}).status_code == 403
    assert hr.post(path, json={**draft, 'email': 'same@example.test'}).status_code == 422
    assert hr.post(path, json={**draft, 'synthetic': False}).status_code == 422
    assert operator.get(path).status_code == candidate.get(path).status_code == 403
    room = hr.post(path, json=draft).raise_for_status().json()['id']
    link = '/workspace/rooms/' + room
    assert hr.get(link).status_code == 404
    assert candidate.get(link).json()['interview']
    sid = candidate.post(link+'/sessions', json={'acknowledged': True}).json()['id']
    assert candidate.get('/workspace/sessions/'+sid).json()['interview']
    endpoint = path+'/'+sid
    assert hr.get(endpoint).status_code == 404
    assert candidate.get(endpoint).json()['ai_remaining'] == 0
    start = dict(index=0, consent=True, voice=False, answer='')
    assert candidate.post(endpoint, json={**start, 'consent': False}).status_code == 422
    assert candidate.post(endpoint, json=start).json()['question']
    assert candidate.post(endpoint, json=start).status_code == 409
    voice = endpoint+'/voice'
    grant = dict(index=0, consent=True)
    assert candidate.post(voice, json=grant).status_code == 403
    quota = dict(id=room, ai_quota=0, voice_quota=1)
    assert hr.post('/workspace/quotas', json=quota).status_code == 403
    assert operator.post('/workspace/quotas', json=quota).status_code == 200
    with ThreadPoolExecutor(max_workers=2) as pool:
        codes = list(pool.map(lambda _: candidate.post(voice, json=grant).status_code, range(2)))
    assert sorted(codes) == [200, 403]
    assert hr.get(path).json()['rooms'][0]['turns'] == []
    with patch.object(interview_rag, 'retrieve', wraps=interview_rag.retrieve) as search:
        for index in range(5):
            answer = dict(index=index, consent=True, voice=index == 0, answer='I built Python APIs.')
            response = candidate.post(endpoint, json=answer).raise_for_status().json()
            assert response['complete'] == (index == 4)
            assert candidate.post(endpoint, json=answer).status_code == 409
        search.assert_called_once()
        assert search.call_args.args[3] == draft['jd']
    result = hr.get(path).json()['rooms'][0]
    assert result['report']['summary'] and len(result['turns']) == 5
    assert 'turns' not in operator.get('/workspace/quotas').json()['rooms'][0]
    # Real pgvector distance + cache; fake provider only.
    vector = json.dumps([1.0] + [0.0]*767)
    with auth.connect() as c, patch.dict(os.environ, GEMINI_API_KEY='synthetic'), \
            patch.object(interview_rag, '_embed', side_effect=[[vector, vector], [vector]]) as embed:
        for _ in range(2):
            assert interview_rag.retrieve(c, room, draft['cv'], 'Python', live=True) == [draft['cv']]
        assert embed.call_args_list[1].args[1] == []
        assert c.execute('SELECT count(*) AS n FROM web_cv_vectors').fetchone()['n'] == 1
    print('PASS HR scope, CSRF, account isolation, concurrent quota, five stages, report, pgvector cache')
