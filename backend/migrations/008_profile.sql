ALTER TABLE auth_accounts
    ADD COLUMN picture text,
    ADD COLUMN display_name text CHECK (length(display_name) BETWEEN 1 AND 100),
    ADD COLUMN headline text NOT NULL DEFAULT '' CHECK (length(headline) <= 120),
    ADD COLUMN profile_cv text NOT NULL DEFAULT '' CHECK (length(profile_cv) <= 12000);
