-- Stable Google OpenID subject for Sign in with Google.
-- Email remains a contact and magic-link field; returning Google login uses GoogleSubject.
ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS GoogleSubject VARCHAR(255) NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_googlesubject
ON "User" (GoogleSubject)
WHERE GoogleSubject IS NOT NULL;
