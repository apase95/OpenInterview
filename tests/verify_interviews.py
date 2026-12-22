"""Exercise the FastAPI routes with the disposable PostgreSQL in verify_auth.py."""
import base64
from concurrent.futures import ThreadPoolExecutor
import json
import os
from unittest.mock import patch
from uuid import uuid4

import pymupdf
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
    profile = '/workspace/profile'
    details = dict(name='Practice candidate', headline='Backend engineer')
    assert TestClient(app).get(profile).status_code == 401
    assert candidate.post(profile, json=details, headers={'origin':'https://invalid.test'}).status_code == 403
    assert candidate.post(profile, json={**details, 'email':'other@example.test'}).status_code == 422
    assert candidate.post(profile, json={**details, 'cv':'Private'}).status_code == 422
    assert candidate.post(profile, json={**details, 'pdf':'invalid', 'synthetic':True}).status_code == 422
    with pymupdf.open() as pdf:
        pdf.new_page().insert_text((40, 40), 'Fictional Redis project')
        encoded = base64.b64encode(pdf.tobytes()).decode()
    saved = candidate.post(profile, json={**details, 'pdf':encoded, 'synthetic':True}).raise_for_status().json()
    assert saved['cv'] == 'Fictional Redis project'
    assert candidate.post(profile, json=details).json() == saved
    assert operator.get(profile).json()['cv'] == ''
    assert saved['cv'] not in operator.get('/workspace/admin').text
    for picture in ['https://example.test/avatar', 'https://lh3.googleusercontent.com/a/test']:
        auth.store.login(settings, dict(sub='viewer', email='viewer@example.test', name='Google', picture=picture),
                         'new-login-'+picture[-1], '')
        current = candidate.get('/auth/me').json()['user']
        assert current['name'] == details['name'] and 'profile_cv' not in current
        assert current['picture'] == (picture if 'googleusercontent' in picture else None)
    access = '/workspace/admin/hr'
    member = dict(account_id=str(auth.store.session(settings, 'viewer')['id']), campaign_id='portfolio', grant=True)
    assert hr.post(access, json=member).status_code == 403
    assert candidate.post(access, json=member).status_code == 403
    assert operator.post(access, json={**member, 'permission': 'admin'}).status_code == 422
    assert operator.post(access, json={**member, 'campaign_id': 'trial-private'}).status_code == 422
    for _ in range(2):
        assert operator.post(access, json=member).status_code == 200
    assert candidate.get('/workspace/interviews').json()['campaigns'] == ['portfolio']
    assert candidate.get('/workspace/admin').status_code == 403
    assert operator.post(access, json={**member, 'grant': False}).status_code == 200
    assert candidate.get('/workspace/interviews').status_code == 403
    assert any(g['revoked_by'] == str(uid) for g in operator.get('/workspace/admin').json()['grants'])
    trials = '/workspace/trials'
    pending = '/workspace/admin/trials'
    assert candidate.get(pending).status_code == 403
    assert candidate.post(trials+'/admin', json={}).status_code == 404
    assert candidate.post(trials+'/ai', json={}, headers={'origin': 'https://invalid.test'}).status_code == 403
    for _ in range(2):
        assert candidate.post(trials+'/ai', json={}).json()['status'] == 'pending'
    assert hr.get(trials).json() == []
    request, = operator.get(pending).json()
    decision = pending+'/'+request['id']+'/approve'
    assert candidate.post(decision, json={}).status_code == 403
    trial_room = operator.post(decision, json={}).raise_for_status().json()['room_id']
    assert operator.post(decision, json={}).status_code == 409
    assert candidate.post(trials+'/ai', json={}).status_code == 409
    assert candidate.get('/workspace/rooms/'+trial_room).json()['minutes'] == 5
    assert hr.get('/workspace/rooms/'+trial_room).status_code == 404
    assert operator.get('/workspace/quotas').json()['rooms'][0]['voice_quota'] == 0
    assert candidate.post(trials+'/ba', json={}).status_code == 200
    request, = operator.get(pending).json()
    assert operator.post(pending+'/'+request['id']+'/decline', json={}).json()['room_id'] is None
    assert candidate.post(trials+'/ba', json={}).json()['status'] == 'pending'
    request, = operator.get(pending).json()
    approve = pending+'/'+request['id']+'/approve'
    for invalid in ({'minutes': 0}, {'minutes': 31}, {'attempts': 6}, {'attempts': True}, {'days': -1}):
        assert operator.post(approve, json=invalid).status_code == 422
    payload = dict(attempts=2, minutes=3, days=1, language='en', ai_quota=4, voice_quota=2, jd='Analyze SQL data.')
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: operator.post(approve, json=payload), range(2)))
    assert sorted(r.status_code for r in results) == [200, 409]
    first, second = next(r.json()['room_ids'] for r in results if r.is_success)
    assert first != second
    def join(key):
        return candidate.post('/workspace/rooms/'+key+'/sessions', json={'acknowledged': True})
    path = '/workspace/interviews'
    timed = path+'/'+join(first).json()['id']
    assert candidate.get(timed).json()['deadline'] is None
    started = candidate.post(timed, json=dict(index=0, consent=True, voice=False, answer='')).json()
    assert started['language'] == 'en' and started['minutes'] == 3 and started['voice_remaining'] == 2
    assert started['deadline'] and started['deadline'] == candidate.get(timed).json()['deadline']
    with auth.connect() as c:
        assert c.execute('''UPDATE web_interviews SET deadline=now()-interval '1 second'
            WHERE room_id=%s AND deadline BETWEEN now()+interval '170 seconds' AND now()+interval '181 seconds'
            RETURNING room_id''', (first,)).fetchone()
    assert candidate.get(timed).json()['expired']
    assert candidate.post(timed, json=dict(index=0, consent=True, voice=False, answer='Late')).status_code == 410
    assert candidate.post(timed+'/voice', json=dict(index=0, consent=True)).status_code == 410
    assert join(first).status_code == 409
    assert candidate.get('/workspace/rooms/'+first).json()['ended_at']
    jd_only = path+'/'+join(second).json()['id']
    assert candidate.get(jd_only).json()['deadline'] is None
    assert hr.get(jd_only).status_code == 404
    with patch.object(interview_rag, 'retrieve', wraps=interview_rag.retrieve) as search:
        for index, answer in [(0, ''), (0, 'First answer'), (1, 'Second answer')]:
            data = dict(index=index, answer=answer, consent=True, voice=False)
            if not answer:
                data['cv_source'] = 'jd'
            assert candidate.post(jd_only, json=data).raise_for_status().json()['cv_source'] == 'jd'
        search.assert_not_called()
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
    assert hr.get(path).json()['rooms'][0]['status'] == 'ready'
    start = dict(index=0, consent=True, voice=False, answer='')
    assert candidate.post(endpoint, json={**start, 'consent': False}).status_code == 422
    assert set(candidate.get(endpoint).json()['cv_sources']) == {'profile', 'room', 'jd'}
    assert candidate.post(endpoint, json={**start, 'cv_source': 'profile'}).json()['question']
    assert candidate.get(endpoint).json()['cv_source'] == 'profile'
    assert candidate.post(endpoint, json={**start, 'answer': 'First', 'cv_source': 'jd'}).status_code == 409
    assert candidate.post(endpoint, json=start).status_code == 409
    assert hr.get(path).json()['rooms'][0]['status'] == 'in_progress'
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
        assert search.call_args.args[2:4] == (saved['cv'], draft['jd'])
    assert candidate.post(profile, json={**details, 'cv':''}).json()['cv'] == ''
    assert candidate.get(profile).json()['cv'] == ''
    result = hr.get(path).json()['rooms'][0]
    assert result['report']['summary'] and len(result['turns']) == 5
    assert result['status'] == 'completed' and result['candidate_email'] == draft['email']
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
