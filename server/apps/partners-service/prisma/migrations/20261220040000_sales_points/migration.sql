CREATE TABLE "sales_points" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "sales_points_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "sales_points_organization_id_idx" ON "sales_points"("organization_id");

ALTER TABLE "sales_points" ADD CONSTRAINT "sales_points_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
