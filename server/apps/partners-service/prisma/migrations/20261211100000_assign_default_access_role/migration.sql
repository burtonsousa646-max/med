BEGIN;

ALTER TABLE "user_profiles" ALTER COLUMN "role_code" SET DEFAULT 'partner-employee';

UPDATE "user_profiles"
SET "role_code" = 'partner-employee'
WHERE "role_code" IS NULL;

ALTER TABLE "user_profiles" ALTER COLUMN "role_code" SET NOT NULL;

COMMIT;
