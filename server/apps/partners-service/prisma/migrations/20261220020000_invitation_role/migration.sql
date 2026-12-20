-- NULL сохраняет прежние приглашения без догадки о выборе отправителя.
ALTER TABLE "invitations"
    ADD COLUMN "role_code" TEXT,
    ADD CONSTRAINT "invitations_role_code_check"
        CHECK ("role_code" IN ('partner-employee', 'partner-manager')),
    ADD CONSTRAINT "invitations_role_code_fkey"
        FOREIGN KEY ("role_code") REFERENCES "access_roles"("code")
        ON DELETE RESTRICT ON UPDATE RESTRICT;
