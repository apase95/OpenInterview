ALTER TABLE web_interviews ADD COLUMN cv_source text
    CHECK (cv_source IN ('profile', 'room', 'jd'));
