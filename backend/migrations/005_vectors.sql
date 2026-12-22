-- Optional: run as the app table owner after installing pgvector in public or extensions.
-- Execute inside a transaction (psql --single-transaction).
SET LOCAL search_path = public, extensions;
CREATE TABLE IF NOT EXISTS web_cv_vectors (
    room_id text REFERENCES web_interviews(room_id) ON DELETE CASCADE,
    position integer NOT NULL,
    embedding vector(768) NOT NULL,
    PRIMARY KEY(room_id, position)
);
ALTER TABLE web_cv_vectors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON web_cv_vectors FROM PUBLIC;
DO $$
DECLARE grantee text;
BEGIN
    FOREACH grantee IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = grantee) THEN
            EXECUTE format('REVOKE ALL ON web_cv_vectors FROM %I', grantee);
        END IF;
    END LOOP;
END $$;
