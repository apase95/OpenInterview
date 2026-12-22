"""Campaign-scoped synthetic interviews. The server owns stage, evidence and spend."""
import base64
import os
import secrets
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Request
from psycopg.types.json import Jsonb
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from backend import auth, interview_engine, interview_rag
from backend.workspace import ROLES, query

router = APIRouter(prefix='/workspace')


class Input(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True, str_strip_whitespace=True)


class TimedRoom(Input):
    minutes: int = Field(default=5, ge=1, le=30)
    language: Literal['vi', 'en'] = 'vi'
    cv: str = Field(default='', max_length=12000)


class TrialApproval(TimedRoom):
    attempts: int = Field(default=1, ge=1, le=5)
    days: int = Field(default=7, ge=1, le=30)
    ai_quota: int = Field(default=5, ge=0, le=5)
    voice_quota: int = Field(default=0, ge=0, le=5)
    jd: str = Field(default='', max_length=6000)


class Assignment(TimedRoom):
    campaign_id: str = Field(min_length=1, max_length=128)
    role_id: str
    title: str = Field(min_length=1, max_length=100)
    jd: str = Field(min_length=1, max_length=6000)
    email: str = Field(min_length=3, max_length=320)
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
    cv_source: Literal['profile', 'room', 'jd'] | None = None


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
               a.email AS candidate_email,i.minutes,
               CASE WHEN i.report IS NOT NULL THEN 'completed'
                    WHEN s.ended_at IS NOT NULL THEN 'ended'
                    WHEN i.deadline<=now() OR r.closes_at<=now() THEN 'expired'
                    WHEN r.opens_at>now() THEN 'scheduled'
                    WHEN i.consent_at IS NOT NULL THEN 'in_progress' ELSE 'ready' END AS status,
               i.report, CASE WHEN i.report IS NOT NULL THEN i.turns ELSE '[]'::jsonb END AS turns
        FROM web_room_previews r JOIN web_interviews i ON i.room_id=r.id
        JOIN auth_accounts a ON a.id=r.candidate_id LEFT JOIN web_session_previews s ON s.room_id=r.id
        WHERE r.campaign_id=ANY(%s) AND r.revoked_at IS NULL ORDER BY r.opens_at DESC LIMIT 100
        ''', (scopes,)).fetchall())
    return {'campaigns': scopes, 'rooms': rows}


async def pdf_text(encoded):
    try:
        raw = base64.b64decode(encoded, validate=True)
        if len(raw) > interview_rag.MAX_PDF_BYTES:
            raise ValueError
        return await query(interview_rag.extract_pdf, raw)
    except (ValueError, HTTPException):
        raise HTTPException(422, 'Use a readable synthetic PDF (1 MiB, 5 pages maximum)') from None


class Profile(Input):
    name: str = Field(max_length=100)
    headline: str = Field(max_length=120)
    pdf: str = Field(default='', max_length=1398104)
    cv: str | None = Field(default=None, max_length=12000)
    synthetic: bool = False


@router.get('/profile')
async def profile(request: Request):
    user = await auth.require_user(request)
    return await query(auth.store.run, lambda c: c.execute('''SELECT coalesce(display_name,name,'') AS name,
        headline,profile_cv AS cv FROM auth_accounts WHERE id=%s''', (user['id'],)).fetchone())


@router.post('/profile')
async def save_profile(request: Request):
    user = await auth.require_user(request, mutation=True)
    data = await body(request, Profile)
    if (data.pdf and data.cv) or ((data.pdf or data.cv) and not data.synthetic):
        raise HTTPException(422, 'Confirm one synthetic CV source')
    cv = await pdf_text(data.pdf) if data.pdf else data.cv
    return await query(auth.store.run, lambda c: c.execute('''UPDATE auth_accounts
        SET display_name=nullif(%s,''),headline=%s,profile_cv=coalesce(%s,profile_cv)
        WHERE id=%s RETURNING coalesce(display_name,name,'') AS name,headline,profile_cv AS cv''',
        (data.name, data.headline, cv, user['id'])).fetchone())


@router.post('/interviews')
async def create(request: Request):
    user = await auth.require_user(request, 'hr', mutation=True)
    data = await body(request, Assignment)
    if data.campaign_id not in campaigns(user):
        raise HTTPException(403, 'Campaign unavailable')
    if not data.synthetic or data.role_id not in {r['role_id'] for r in ROLES} or (data.pdf and data.cv):
        raise HTTPException(422, 'Select a valid role and one synthetic CV source at most')
    if data.pdf:
        data.cv = await pdf_text(data.pdf)

    def insert(c):
        candidates = c.execute('SELECT id FROM auth_accounts WHERE lower(email)=lower(%s) LIMIT 2',
                               (data.email,)).fetchall()
        if len(candidates) != 1:
            raise HTTPException(422, 'A unique signed-in candidate account is required')
        return {'id': assign(c, candidates[0]['id'], data.campaign_id, data.title, data.role_id,
                             user['email'], data.jd, data)}
    return await query(auth.store.run, insert)


def assign(c, account, campaign, title, role, contact, jd, settings):
    key = secrets.token_urlsafe(24)
    trial = isinstance(settings, TrialApproval)
    c.execute('''INSERT INTO web_room_previews
        (id,candidate_id,campaign_id,campaign_name,role_id,opens_at,closes_at,timezone,contact)
        VALUES (%s,%s,%s,%s,%s,now(),now()+make_interval(days=>%s),'UTC',%s)''',
        (key, account, campaign, title, role, settings.days if trial else 7, contact))
    c.execute('''INSERT INTO web_interviews(room_id,jd,cv,language,minutes,ai_quota,voice_quota)
                 VALUES (%s,%s,%s,%s,%s,%s,%s)''',
              (key, jd, settings.cv, settings.language, settings.minutes,
               settings.ai_quota if trial else 0, settings.voice_quota if trial else 0))
    return key


TRIAL_JD = {
    'ba': 'Analyze business requirements and prepare SQL reports.',
    'devops': 'Operate Linux services and Docker deployments.',
    'fullstack': 'Build React applications with REST APIs.',
    'frontend': 'Build accessible interfaces using React and TypeScript.',
    'backend': 'Develop Python APIs backed by PostgreSQL.',
    'ai': 'Build RAG applications with Python and evaluate LLM answers.',
}


@router.get('/trials')
async def my_trials(request: Request):
    user = await auth.require_user(request)
    return await query(auth.store.run, lambda c: c.execute('''
        SELECT DISTINCT ON (role_id) role_id, CASE WHEN reviewed_at IS NULL THEN 'pending'
            WHEN room_id IS NULL THEN 'declined' ELSE 'approved' END AS status
        FROM web_role_trials WHERE account_id=%s ORDER BY role_id, requested_at DESC
        ''', (user['id'],)).fetchall())


@router.post('/trials/{role}')
async def register(role: str, request: Request):
    user = await auth.require_user(request, mutation=True)
    if role not in TRIAL_JD:
        raise HTTPException(404, 'Unknown role')

    def insert(c):
        c.execute('SELECT id FROM auth_accounts WHERE id=%s FOR UPDATE', (user['id'],))
        active = c.execute('''SELECT FROM web_room_previews r LEFT JOIN web_session_previews s ON s.room_id=r.id
            LEFT JOIN web_interviews i ON i.room_id=r.id
            WHERE r.candidate_id=%s AND r.role_id=%s AND r.revoked_at IS NULL AND r.closes_at>now()
            AND (i.deadline IS NULL OR i.deadline>now()) AND s.ended_at IS NULL''', (user['id'], role)).fetchone()
        if active is not None:
            raise HTTPException(409, 'Room already assigned')
        c.execute('''INSERT INTO web_role_trials(id,account_id,role_id) VALUES (%s,%s,%s)
            ON CONFLICT (account_id,role_id) WHERE reviewed_at IS NULL DO NOTHING''',
            (uuid4(), user['id'], role))
        return {'role_id': role, 'status': 'pending'}
    return await query(auth.store.run, insert)


@router.get('/admin/trials')
async def pending_trials(request: Request):
    await auth.require_user(request, 'admin')
    rows = await query(auth.store.run, lambda c: c.execute('''
        SELECT t.id,t.role_id,t.requested_at,a.email FROM web_role_trials t JOIN auth_accounts a ON a.id=t.account_id
        WHERE t.reviewed_at IS NULL ORDER BY t.requested_at LIMIT 100''').fetchall())
    return [row | {'jd': TRIAL_JD[row['role_id']]} for row in rows]


@router.post('/admin/trials/{trial_id}/{decision}')
async def review(trial_id: UUID, decision: Literal['approve', 'decline'], request: Request):
    user = await auth.require_user(request, 'admin', mutation=True)

    settings = await body(request, TrialApproval) if decision == 'approve' else None

    def update(c):
        trial = c.execute('''SELECT account_id,role_id FROM web_role_trials
            WHERE id=%s AND reviewed_at IS NULL FOR UPDATE''', (trial_id,)).fetchone()
        if not trial:
            raise HTTPException(409, 'Request already reviewed or unavailable')
        rooms = []
        if settings:
            role = trial['role_id']
            name = next(r['name'] for r in ROLES if r['role_id'] == role)
            for number in range(1, settings.attempts + 1):
                title = f'{name} trial · {number}/{settings.attempts}'
                rooms.append(assign(c, trial['account_id'], 'trial-' + str(trial_id), title, role,
                                    'OpenInterview Admin', settings.jd or TRIAL_JD[role], settings))
        room = rooms[0] if rooms else None
        c.execute('UPDATE web_role_trials SET reviewed_at=now(),reviewed_by=%s,room_id=%s WHERE id=%s',
                  (user['id'], room, trial_id))
        return {'room_id': room, 'room_ids': rooms}
    return await query(auth.store.run, update)


class HRAccess(Input):
    account_id: str = Field(max_length=36)
    campaign_id: str = Field(pattern=r'^[a-z0-9][a-z0-9_-]{0,63}$')
    grant: bool


@router.post('/admin/hr')
async def change_hr(request: Request):
    admin = await auth.require_user(request, 'admin', mutation=True)
    data = await body(request, HRAccess)
    try:
        account = UUID(data.account_id)
    except ValueError:
        raise HTTPException(422, 'Invalid account') from None
    if data.campaign_id.startswith('trial-'):
        raise HTTPException(422, 'Reserved campaign')

    def update(c):
        if not c.execute('SELECT id FROM auth_accounts WHERE id=%s FOR UPDATE', (account,)).fetchone():
            raise HTTPException(404, 'Account unavailable')
        if data.grant:
            c.execute('''INSERT INTO web_access_grants
                (id,account_id,permission,campaign_id,granted_by,confirmed_at)
                SELECT %s,%s,'hr',%s,%s,now() WHERE NOT EXISTS (
                  SELECT FROM web_access_grants WHERE account_id=%s AND campaign_id=%s
                  AND permission='hr' AND revoked_at IS NULL AND confirmed_at IS NOT NULL)''',
                (uuid4(), account, data.campaign_id, admin['id'], account, data.campaign_id))
        else:
            c.execute('''UPDATE web_access_grants SET revoked_at=now(),revoked_by=%s
                WHERE account_id=%s AND campaign_id=%s AND permission='hr' AND revoked_at IS NULL''',
                (admin['id'], account, data.campaign_id))
        return {'granted': data.grant}
    return await query(auth.store.run, update)


@router.get('/quotas')
async def quotas(request: Request):
    await auth.require_user(request, 'admin')
    rows = await query(auth.store.run, lambda c: c.execute('''
        SELECT r.id,r.campaign_name AS title,a.email AS candidate_email,i.minutes,
               i.ai_quota,i.voice_quota,i.ai_used,i.voice_used
        FROM web_room_previews r JOIN web_interviews i ON i.room_id=r.id
        JOIN auth_accounts a ON a.id=r.candidate_id LEFT JOIN web_session_previews s ON s.room_id=r.id
        WHERE r.revoked_at IS NULL AND r.closes_at>now() AND s.ended_at IS NULL
          AND (i.deadline IS NULL OR i.deadline>now()) ORDER BY r.opens_at DESC,r.campaign_name LIMIT 100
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
    return {k: row[k] for k in ('title', 'language', 'turns', 'question', 'minutes', 'deadline', 'server_time')} | {
        'expired': expired(row),
        'cv_source': row['cv_source'],
        'cv_sources': [source for source, available in (
            ('profile', row['has_profile_cv']), ('room', bool(row['cv'])), ('jd', True)) if available],
        'complete': row['report'] is not None,
        'voice_remaining': max(0, row['voice_quota'] - row['voice_used']),
        'ai_remaining': max(0, row['ai_quota'] - row['ai_used']),
    }


def expired(row):
    return row['report'] is None and row['deadline'] is not None and row['deadline'] <= row['server_time']


def transition(c, user_id, session_id, data=None):
    # End, quota edits and concurrent submissions serialize on the same rows.
    row = c.execute('''SELECT i.*, r.campaign_name AS title, r.closes_at, s.ended_at,
        EXISTS(SELECT FROM auth_accounts a WHERE a.id=r.candidate_id AND a.profile_cv<>'') AS has_profile_cv
        FROM web_session_previews s JOIN web_room_previews r ON r.id=s.room_id
        JOIN web_interviews i ON i.room_id=r.id
        WHERE s.id=%s AND r.candidate_id=%s AND r.revoked_at IS NULL
          AND r.opens_at<=now() AND r.closes_at>now() FOR UPDATE OF s,i,r''',
        (session_id, user_id)).fetchone()
    if not row:
        raise HTTPException(404, 'Session unavailable')
    # Read wall time after acquiring locks: transaction now() can predate a wait.
    row['server_time'] = c.execute('SELECT clock_timestamp() AS t').fetchone()['t']
    if data is None:
        return view(row)
    if expired(row) or row['closes_at'] <= row['server_time']:
        raise HTTPException(410, 'Attempt expired')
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
        return {'voice_remaining': row['voice_quota'] - row['voice_used'] - 1,
                'deadline': row['deadline'], 'server_time': row['server_time']}
    if data.voice and (row['voice_index'] != data.index or not row['voice_quota']):
        raise HTTPException(403, 'Voice approval required')
    if bool(data.answer) != bool(row['question']):
        raise HTTPException(409, 'Start once, then provide one answer per question')
    if row['question']:
        turns.append({'question': row['question'], 'answer': data.answer})
    stage = len(turns)
    if stage == 0:
        source = data.cv_source or 'jd'
        if (source == 'profile' and not row['has_profile_cv']) or (source == 'room' and not row['cv']):
            raise HTTPException(409, 'CV is no longer available')
        row['cv_source'] = source
    elif data.cv_source is not None:
        raise HTTPException(409, 'CV selection is fixed after starting')
    if stage == 5:
        row['question'] = None
        row['report'] = interview_engine.report(turns, row['language'])
        c.execute('UPDATE web_session_previews SET ended_at=now() WHERE id=%s', (session_id,))
    else:
        live = (stage in (2, 3) and not (stage == 3 and interview_engine.unsafe_context(turns[-1]['answer']))
                and row['ai_used'] < row['ai_quota'] and os.getenv('INTERVIEW_LIVE') == 'true'
                and bool(os.getenv('GEMINI_API_KEY')))
        evidence = []
        # Only the first technical question needs CV evidence. The next follows
        # the candidate's answer, which must not be sent to the embedding API.
        if stage == 2 and row['cv_source'] in ('profile', 'room'):
            personal = row['cv_source'] == 'profile'
            cv = (c.execute('SELECT profile_cv FROM auth_accounts WHERE id=%s', (user_id,)).fetchone()['profile_cv']
                  if personal else row['cv'])
            if cv:
                c.execute('SET LOCAL search_path = public, extensions')
                # Profile text is editable. Never reuse or retain its vectors in the immutable room cache.
                with c.transaction(force_rollback=personal):
                    if personal and live and c.execute("SELECT to_regclass('web_cv_vectors') AS tbl").fetchone()['tbl']:
                        c.execute('DELETE FROM web_cv_vectors WHERE room_id=%s', (row['room_id'],))
                    evidence = interview_rag.retrieve(c, row['room_id'], cv, row['jd'], live=live)
        row['question'] = interview_engine.question(stage, row['language'], row['jd'],
            [t['answer'] for t in turns], evidence, live=live)
        row['ai_used'] += int(live)
    # The first question must be available before the candidate's clock starts.
    row.update(c.execute('''UPDATE web_interviews SET consent_at=coalesce(consent_at,now()),turns=%s,
        question=%s,ai_used=%s,report=%s,cv_source=%s,
        deadline=coalesce(deadline, least(%s,clock_timestamp()+make_interval(mins=>minutes)))
        WHERE room_id=%s RETURNING deadline,clock_timestamp() AS server_time''',
        (Jsonb(turns), row['question'], row['ai_used'], Jsonb(row['report']) if row['report'] else None,
         row['cv_source'], row['closes_at'], row['room_id'])).fetchone())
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
