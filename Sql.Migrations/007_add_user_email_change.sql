-- Pending email-change confirmation fields on User.
-- Email stays unchanged until the new mailbox confirms the request.
ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS PendingEmail VARCHAR(255) NULL;

ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS EmailChangeTokenHash VARCHAR(64) NULL;

ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS EmailChangeExpiresAt TIMESTAMPTZ NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_emailchangetokenhash
ON "User" (EmailChangeTokenHash)
WHERE EmailChangeTokenHash IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_pendingemail
ON "User" (PendingEmail)
WHERE PendingEmail IS NOT NULL;
