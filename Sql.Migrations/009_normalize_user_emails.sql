-- Store User emails in lowercase trimmed form so lookups can be exact matches.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "User"
    WHERE Email IS NOT NULL
    GROUP BY LOWER(TRIM(Email))
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot normalize User.Email: case-insensitive duplicates exist';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "User"
    WHERE PendingEmail IS NOT NULL
    GROUP BY LOWER(TRIM(PendingEmail))
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot normalize User.PendingEmail: case-insensitive duplicates exist';
  END IF;
END $$;

UPDATE "User"
SET Email = LOWER(TRIM(Email)),
    UpdatedAt = NOW()
WHERE Email IS NOT NULL
  AND Email <> LOWER(TRIM(Email));

UPDATE "User"
SET PendingEmail = LOWER(TRIM(PendingEmail)),
    UpdatedAt = NOW()
WHERE PendingEmail IS NOT NULL
  AND PendingEmail <> LOWER(TRIM(PendingEmail));
