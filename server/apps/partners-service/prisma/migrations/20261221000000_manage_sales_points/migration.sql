BEGIN;

ALTER TABLE sales_points ADD COLUMN revision BIGINT NOT NULL DEFAULT 1
    CHECK (revision BETWEEN 1 AND 4294967295);
CREATE INDEX sales_points_organization_id_id_idx ON sales_points (organization_id, id);

CREATE TABLE sales_point_receipts (
    actor_user_id UUID NOT NULL,
    organization_id UUID NOT NULL,
    idempotency_key UUID NOT NULL,
    operation TEXT NOT NULL CHECK (operation IN ('create', 'update')),
    request_hash TEXT NOT NULL,
    sales_point_id UUID NOT NULL,
    revision BIGINT NOT NULL CHECK (revision BETWEEN 1 AND 4294967295),
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    is_active BOOLEAN NOT NULL,
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (actor_user_id, organization_id, idempotency_key)
);

INSERT INTO access_permissions (code, kind, section_code)
VALUES ('organization.points.manage', 'action', 'organization.access');

INSERT INTO access_role_permissions (role_code, permission_code)
VALUES ('partner-manager', 'organization.points.manage');

COMMIT;
