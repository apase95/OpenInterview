"""Campaign-scoped synthetic interviews. The server owns stage, evidence and spend."""
import base64
import os
import secrets
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from psycopg.types.json import Jsonb
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from backend import auth, interview_engine, interview_rag
from backend.workspace import ROLES, query

router = APIRouter(prefix='/workspace')


class Input(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True, str_strip_whitespace=True)


class Assignment(Input):
    campaign_id: str = Field(min_length=1, max_length=128)
    role_id: str
    title: str = Field(min_length=1, max_length=100)
    jd: str = Field(min_length=1, max_length=6000)
    language: Literal['vi', 'en']
    email: str = Field(min_length=3, max_length=320)
    cv: str = Field(default='', max_length=12000)
    pdf: str = Field(default='', max_length=1398104)
    synthetic: bool


class Quota(Input):
    id: str = Field(max_length=80)
    ai_quota: int = Field(ge=0, le=5)
    voice_quota: int = Field(ge=0, le=5)


class Consent(Input):
    index: int = Field(ge=0, le=4)
    consent: bool


class Answer(Consent):
    answer: str = Field(max_length=2000)
    voice: bool


async def body(request, model):
    # Never echo CV, transcript, or provider input in a validation response.
    try:
        return model.model_validate(await request.json())
    except (ValidationError, ValueError, RecursionError):
        raise HTTPException(422, 'Invalid interview details') from None


def campaigns(user):
    return [g['campaign_id'] for g in user['grants'] if g['permission'] == 'hr']


@router.get('/interviews')
async def rooms(request: Request):
    scopes = campaigns(await auth.require_user(request, 'hr'))
    rows = await query(auth.store.run, lambda c: c.execute('''
        SELECT r.id,r.campaign_id,r.campaign_name AS title,i.language,i.ai_quota,i.voice_quota,
               i.report, CASE WHEN i.report IS NOT NULL THEN i.turns ELSE '[]'::jsonb END AS turns
        FROM web_room_previews r JOIN web_interviews i ON i.room_id=r.id
        WHERE r.campaign_id=ANY(%s) AND r.revoked_at IS NULL ORDER BY r.opens_at DESC LIMIT 100
        ''', (scopes,)).fetchall())
    return {'campaigns': scopes, 'rooms': rows}


@router.post('/interviews')
async def create(request: Request):
    user = await auth.require_user(request, 'hr', mutation=True)
    data = await body(request, Assignment)
    if data.campaign_id not in campaigns(user):
        raise HTTPException(403, 'Campaign unavailable')
    if not data.synthetic or data.role_id not in {r['role_id'] for r in ROLES} or (data.pdf and data.cv):
        raise HTTPException(422, 'Select a valid role and one synthetic CV source at most')
    if data.pdf:
        try:
            raw = base64.b64decode(data.pdf, validate=True)
            if len(raw) > 1048576:
                raise ValueError
            data.cv = await query(interview_rag.extract_pdf, raw)
        except (ValueError, HTTPException):
            raise HTTPException(422, 'Use a readable synthetic PDF (1 MiB, 5 pages maximum)') from None

    def insert(c):
        candidates = c.execute('SELECT id FROM auth_accounts WHERE lower(email)=lower(%s) LIMIT 2',
                               (data.email,)).fetchall()
        if len(candidates) != 1:
            raise HTTPException(422, 'A unique signed-in candidate account is required')
        key = secrets.token_urlsafe(24)
        c.execute('''INSERT INTO web_room_previews
            (id,candidate_id,campaign_id,campaign_name,role_id,opens_at,closes_at,timezone,contact)
            VALUES (%s,%s,%s,%s,%s,now(),now()+interval '7 days','UTC',%s)''',
            (key, candidates[0]['id'], data.campaign_id, data.title, data.role_id, user['email']))
        c.execute('INSERT INTO web_interviews(room_id,jd,cv,language) VALUES (%s,%s,%s,%s)',
                  (key, data.jd, data.cv, data.language))
        return {'id': key}
    return await query(auth.store.run, insert)


@router.get('/quotas')
async def quotas(request: Request):
    await auth.require_user(request, 'admin')
    rows = await query(auth.store.run, lambda c: c.execute('''
        SELECT r.id,r.campaign_name AS title,i.ai_quota,i.voice_quota,i.ai_used,i.voice_used
        FROM web_room_previews r JOIN web_interviews i ON i.room_id=r.id
        WHERE r.revoked_at IS NULL AND r.closes_at>now() ORDER BY r.opens_at DESC LIMIT 100
        ''').fetchall())
    return {'rooms': rows}


@router.post('/quotas')
async def approve(request: Request):
    await auth.require_user(request, 'admin', mutation=True)
    data = await body(request, Quota)
    row = await query(auth.store.run, lambda c: c.execute('''
        UPDATE web_interviews SET ai_quota=%s,voice_quota=%s WHERE room_id=%s RETURNING room_id AS id
        ''', (data.ai_quota, data.voice_quota, data.id)).fetchone())
    if not row:
        raise HTTPException(404, 'Room unavailable')
    return row


def view(row):
    return {k: row[k] for k in ('title', 'language', 'turns', 'question')} | {
        'complete': row['report'] is not None,
        'voice_remaining': max(0, row['voice_quota'] - row['voice_used']),
        'ai_remaining': max(0, row['ai_quota'] - row['ai_used']),
    }


def transition(c, user_id, session_id, data=None):
    # End, quota edits and concurrent submissions serialize on the same rows.
    row = c.execute('''SELECT i.*, r.campaign_name AS title, s.ended_at
        FROM web_session_previews s JOIN web_room_previews r ON r.id=s.room_id
        JOIN web_interviews i ON i.room_id=r.id
        WHERE s.id=%s AND r.candidate_id=%s AND r.revoked_at IS NULL
          AND r.opens_at<=now() AND r.closes_at>now() FOR UPDATE OF s,i,r''',
        (session_id, user_id)).fetchone()
    if not row:
        raise HTTPException(404, 'Session unavailable')
    if data is None:
        return view(row)
    turns = row['turns']
    if not data.consent:
        raise HTTPException(422, 'Explicit consent required')
    if row['ended_at'] or row['report'] or data.index != len(turns):
        raise HTTPException(409, 'Session changed; refresh before continuing')
    if not isinstance(data, Answer):
        if not row['question'] or row['voice_used'] >= row['voice_quota'] or row['voice_index'] == data.index:
            raise HTTPException(403, 'Voice unavailable for this turn')
        c.execute('UPDATE web_interviews SET voice_index=%s,voice_used=voice_used+1 WHERE room_id=%s',
                  (data.index, row['room_id']))
        return {'voice_remaining': row['voice_quota'] - row['voice_used'] - 1}
    if data.voice and (row['voice_index'] != data.index or not row['voice_quota']):
        raise HTTPException(403, 'Voice approval required')
    if bool(data.answer) != bool(row['question']):
        raise HTTPException(409, 'Start once, then provide one answer per question')
    if row['question']:
        turns.append({'question': row['question'], 'answer': data.answer})
    stage = len(turns)
    if stage == 5:
        row['question'] = None
        row['report'] = interview_engine.report(turns, row['language'])
        c.execute('UPDATE web_session_previews SET ended_at=now() WHERE id=%s', (session_id,))
    else:
        live = (row['ai_used'] < row['ai_quota'] and os.getenv('INTERVIEW_LIVE') == 'true'
                and bool(os.getenv('GEMINI_API_KEY')))
        evidence = []
        # Only the first technical question needs CV evidence. The next follows
        # the candidate's answer, which must not be sent to the embedding API.
        if stage == 2 and row['cv']:
            c.execute('SET LOCAL search_path = public, extensions')
            evidence = interview_rag.retrieve(c, row['room_id'], row['cv'], row['jd'], live=live)
        row['question'] = interview_engine.question(stage, row['language'], row['jd'],
            [t['answer'] for t in turns], evidence, live=live)
        row['ai_used'] += int(live)
    c.execute('''UPDATE web_interviews SET consent_at=coalesce(consent_at,now()),turns=%s,
        question=%s,ai_used=%s,report=%s WHERE room_id=%s''',
        (Jsonb(turns), row['question'], row['ai_used'], Jsonb(row['report']) if row['report'] else None,
         row['room_id']))
    return view(row)


async def session_action(request, session_id, model=None):
    user = await auth.require_user(request, mutation=model is not None)
    data = await body(request, model) if model else None
    return await query(auth.store.run, lambda c: transition(c, user['id'], session_id, data))


@router.get('/interviews/{session_id}')
async def current(session_id: str, request: Request):
    return await session_action(request, session_id)


@router.post('/interviews/{session_id}')
async def advance(session_id: str, request: Request):
    return await session_action(request, session_id, Answer)


@router.post('/interviews/{session_id}/voice')
async def voice(session_id: str, request: Request):
    return await session_action(request, session_id, Consent)
