-- Only explicitly created interviews attach to a verified-account assignment.
CREATE TABLE web_interviews (
    room_id text PRIMARY KEY REFERENCES web_room_previews(id),
    jd text NOT NULL CHECK (length(jd) BETWEEN 1 AND 6000),
    cv text NOT NULL CHECK (length(cv) <= 12000),
    language text NOT NULL CHECK (language IN ('en','vi')),
    ai_quota smallint NOT NULL DEFAULT 0 CHECK (ai_quota BETWEEN 0 AND 5),
    voice_quota smallint NOT NULL DEFAULT 0 CHECK (voice_quota BETWEEN 0 AND 5),
    ai_used smallint NOT NULL DEFAULT 0 CHECK (ai_used BETWEEN 0 AND 5),
    voice_used smallint NOT NULL DEFAULT 0 CHECK (voice_used BETWEEN 0 AND 5),
    consent_at timestamptz,
    voice_index smallint CHECK (voice_index BETWEEN 0 AND 4),
    question text,
    turns jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_array_length(turns) <= 5),
    report jsonb
);
ALTER TABLE web_interviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON web_interviews FROM PUBLIC;
DO $$
DECLARE grantee text;
BEGIN
    FOREACH grantee IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = grantee) THEN
            EXECUTE format('REVOKE ALL ON web_interviews FROM %I', grantee);
        END IF;
    END LOOP;
END $$;
