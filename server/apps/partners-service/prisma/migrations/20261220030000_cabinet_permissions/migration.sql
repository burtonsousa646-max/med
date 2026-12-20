BEGIN;

-- При совпадении кода уже настроенное право должно иметь тот же смысл.
CREATE TEMP TABLE cabinet_permissions (
    code TEXT PRIMARY KEY,
    section_code TEXT,
    roles TEXT[] NOT NULL
) ON COMMIT DROP;

INSERT INTO cabinet_permissions (code, section_code, roles)
SELECT permission.code, permission.section_code, audience.roles
FROM (VALUES
    ('partners', ARRAY['partner-employee', 'partner-manager']),
    ('manager', ARRAY['partner-manager']),
    ('staff', ARRAY['platform-branch-employee', 'platform-manager-employee']),
    ('platform_manager', ARRAY['platform-manager-employee'])
) AS audience(name, roles)
JOIN (VALUES
    ('my-campaigns.access', NULL, 'partners'),
    ('campaigns.read', 'my-campaigns.access', 'partners'),
    ('campaigns.create', 'my-campaigns.access', 'partners'),
    ('campaigns.edit', 'my-campaigns.access', 'partners'),
    ('campaigns.delete', 'my-campaigns.access', 'partners'),
    ('campaigns.submit', 'my-campaigns.access', 'partners'),
    ('campaigns.approve', 'my-campaigns.access', 'manager'),
    ('campaigns.launch', 'my-campaigns.access', 'manager'),
    ('organization.access', NULL, 'partners'),
    ('organization.register', 'organization.access', 'partners'),
    ('organization.invite', 'organization.access', 'manager'),
    ('staff-tasks.access', NULL, 'staff'),
    ('staff-campaigns.access', NULL, 'staff'),
    ('staff.signature', 'staff-campaigns.access', 'staff'),
    ('staff.reuse', 'staff-campaigns.access', 'staff'),
    ('staff.moderate', 'staff-campaigns.access', 'staff'),
    ('staff.erid', 'staff-campaigns.access', 'staff'),
    ('staff.payment', 'staff-campaigns.access', 'platform_manager'),
    ('staff.assign', 'staff-campaigns.access', 'platform_manager'),
    ('staff-team.access', NULL, 'platform_manager'),
    ('staff.manage', 'staff-team.access', 'platform_manager')
) AS permission(code, section_code, audience_name) ON permission.audience_name = audience.name;

INSERT INTO access_permissions (code, kind, section_code)
SELECT code, (CASE WHEN section_code IS NULL THEN 'section' ELSE 'action' END)::access_permission_kind,
       section_code
FROM cabinet_permissions
ON CONFLICT (code) DO NOTHING;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM cabinet_permissions expected
        JOIN access_permissions actual USING (code)
        WHERE actual.section_code IS DISTINCT FROM expected.section_code
    ) THEN
        RAISE EXCEPTION 'Существующее разрешение связано с другим разделом кабинета';
    END IF;
END $$;

INSERT INTO access_role_permissions (role_code, permission_code)
SELECT unnest(roles), code FROM cabinet_permissions
ON CONFLICT (role_code, permission_code) DO NOTHING;

COMMIT;
