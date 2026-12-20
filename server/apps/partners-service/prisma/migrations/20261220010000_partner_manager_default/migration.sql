BEGIN;

ALTER TABLE "user_profiles" ALTER COLUMN "role_code" SET DEFAULT 'partner-manager';

-- Историческая запись о создании организации сама по себе не подтверждает членство.
UPDATE "user_profiles" AS p
SET "role_code" = 'partner-manager'
FROM "organizations" AS o
WHERE p."role_code" = 'partner-employee'
  AND o."first_representative_id" = p."id"
  AND o."id" = p."organization_id";

-- Несогласованные связи проверяются отдельно. В журнал выводим только их количество.
DO $$
DECLARE
    mismatches bigint;
BEGIN
    SELECT count(*) INTO mismatches
    FROM "organizations" AS o
    JOIN "user_profiles" AS p ON p."id" = o."first_representative_id"
    WHERE p."organization_id" IS DISTINCT FROM o."id";

    IF mismatches > 0 THEN
        RAISE WARNING 'Первых представителей без соответствующего членства требуется проверить: %', mismatches;
    END IF;
END $$;

COMMIT;
