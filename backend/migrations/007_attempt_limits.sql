-- One immutable room and transcript per attempt. Joining does not start the clock.
ALTER TABLE web_interviews
    ADD COLUMN minutes smallint NOT NULL DEFAULT 5 CHECK (minutes BETWEEN 1 AND 30),
    ADD COLUMN deadline timestamptz;
UPDATE web_interviews i SET deadline=least(r.closes_at,i.consent_at+interval '5 minutes')
FROM web_room_previews r WHERE r.id=i.room_id AND i.consent_at IS NOT NULL;
ALTER TABLE web_access_grants ADD COLUMN revoked_by uuid REFERENCES auth_accounts(id);
