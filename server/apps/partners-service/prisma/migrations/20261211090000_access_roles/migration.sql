CREATE TYPE "access_permission_kind" AS ENUM ('section', 'action');

CREATE TABLE "access_roles" (
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    CONSTRAINT "access_roles_pkey" PRIMARY KEY ("code")
);

CREATE TABLE "access_permissions" (
    "code" TEXT NOT NULL,
    "kind" "access_permission_kind" NOT NULL,
    "section_code" TEXT,
    CONSTRAINT "access_permissions_pkey" PRIMARY KEY ("code"),
    CONSTRAINT "access_permissions_section_link_check" CHECK (
        ("kind" = 'section' AND "section_code" IS NULL) OR
        ("kind" = 'action' AND "section_code" IS NOT NULL AND "section_code" <> "code")
    ),
    CONSTRAINT "access_permissions_section_code_fkey"
        FOREIGN KEY ("section_code") REFERENCES "access_permissions"("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE "access_role_permissions" (
    "role_code" TEXT NOT NULL,
    "permission_code" TEXT NOT NULL,
    CONSTRAINT "access_role_permissions_pkey" PRIMARY KEY ("role_code", "permission_code"),
    CONSTRAINT "access_role_permissions_role_code_fkey"
        FOREIGN KEY ("role_code") REFERENCES "access_roles"("code") ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT "access_role_permissions_permission_code_fkey"
        FOREIGN KEY ("permission_code") REFERENCES "access_permissions"("code") ON DELETE CASCADE ON UPDATE RESTRICT
);

-- Роли существующих пользователей назначаются после согласования перехода.
ALTER TABLE "user_profiles" ADD COLUMN "role_code" TEXT;
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_role_code_fkey"
    FOREIGN KEY ("role_code") REFERENCES "access_roles"("code") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX "user_profiles_role_code_idx" ON "user_profiles"("role_code");
CREATE INDEX "access_permissions_section_code_idx" ON "access_permissions"("section_code");
CREATE INDEX "access_role_permissions_permission_code_idx" ON "access_role_permissions"("permission_code");

INSERT INTO "access_roles" ("code", "title") VALUES
    ('partner-employee', 'Сотрудник партнёра'),
    ('partner-manager', 'Менеджер партнёра'),
    ('platform-branch-employee', 'Сотрудник филиала платформы'),
    ('platform-manager-employee', 'Сотрудник менеджер платформы');
