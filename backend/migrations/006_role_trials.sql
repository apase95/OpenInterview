CREATE TABLE web_role_trials (
    id uuid PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES auth_accounts(id),
    role_id text NOT NULL CHECK (role_id IN ('ba','devops','fullstack','frontend','backend','ai')),
    requested_at timestamptz NOT NULL DEFAULT now(),
    reviewed_by uuid REFERENCES auth_accounts(id),
    reviewed_at timestamptz,
    room_id text UNIQUE REFERENCES web_room_previews(id),
    CHECK ((reviewed_by IS NULL) = (reviewed_at IS NULL)),
    CHECK (room_id IS NULL OR reviewed_at IS NOT NULL)
);
CREATE UNIQUE INDEX one_pending_trial ON web_role_trials(account_id,role_id) WHERE reviewed_at IS NULL;
ALTER TABLE web_role_trials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON web_role_trials FROM PUBLIC;
DO $$
DECLARE grantee text;
BEGIN
    FOREACH grantee IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = grantee) THEN
            EXECUTE format('REVOKE ALL ON web_role_trials FROM %I', grantee);
        END IF;
    END LOOP;
END $$;
