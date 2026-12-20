CREATE SCHEMA IF NOT EXISTS "public";

CREATE TYPE "campaign_status" AS ENUM ('draft', 'pending', 'changes_required', 'approved', 'signature_required', 'signature_review', 'moderation', 'awaiting_publication', 'dispatched', 'published', 'delivery_rejected');

CREATE TYPE "profile_field" AS ENUM ('inn', 'phone', 'email', 'customer_name');

CREATE TABLE "campaigns" (
    "id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "editor_id" UUID NOT NULL,
    "organization_id" UUID,
    "branch_id" TEXT,
    "status" "campaign_status" NOT NULL DEFAULT 'draft',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "content_revision" INTEGER NOT NULL DEFAULT 1,
    "approved_revision" INTEGER,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business_snapshots" (
    "campaign_id" UUID NOT NULL,
    "locked_fields" "profile_field"[] DEFAULT ARRAY[]::"profile_field"[],
    "inn" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "offer_accepted" BOOLEAN,
    "customer_name" TEXT,
    "business_name" TEXT,
    "industry" TEXT,
    "city" TEXT,
    "website" TEXT,
    "kpp" TEXT,
    "ogrn" TEXT,
    "okved" TEXT,
    "registry_address" TEXT,

    CONSTRAINT "business_snapshots_pkey" PRIMARY KEY ("campaign_id")
);

CREATE TABLE "proposals" (
    "campaign_id" UUID NOT NULL,
    "offer_id" UUID,
    "title" TEXT,
    "terms" TEXT,
    "promo_code" TEXT,
    "discount_percent" INTEGER,
    "activation_url" TEXT,
    "channel" TEXT,
    "starts_on" DATE,
    "ends_on" DATE,
    "region_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "proposals_pkey" PRIMARY KEY ("campaign_id")
);

CREATE TABLE "campaign_locations" (
    "campaign_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "sales_point_id" UUID,
    "name" TEXT,
    "address" TEXT,

    CONSTRAINT "campaign_locations_pkey" PRIMARY KEY ("campaign_id","position")
);

CREATE TABLE "decisions" (
    "id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "content_revision" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "actor_id" UUID NOT NULL,
    "decided_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT,

    CONSTRAINT "decisions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "command_receipts" (
    "actor_id" UUID NOT NULL,
    "operation" TEXT NOT NULL,
    "key" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "request_hash" TEXT NOT NULL,
    "result_revision" INTEGER NOT NULL,

    CONSTRAINT "command_receipts_pkey" PRIMARY KEY ("actor_id","operation","key")
);

CREATE INDEX "campaigns_author_id_updated_at_id_idx" ON "campaigns"("author_id", "updated_at" DESC, "id" DESC);

CREATE INDEX "campaigns_organization_id_updated_at_id_idx" ON "campaigns"("organization_id", "updated_at" DESC, "id" DESC);

CREATE UNIQUE INDEX "proposals_offer_id_key" ON "proposals"("offer_id");

CREATE UNIQUE INDEX "campaign_locations_campaign_id_sales_point_id_key" ON "campaign_locations"("campaign_id", "sales_point_id");

CREATE INDEX "decisions_campaign_id_content_revision_decided_at_idx" ON "decisions"("campaign_id", "content_revision", "decided_at");

ALTER TABLE "business_snapshots" ADD CONSTRAINT "business_snapshots_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "proposals" ADD CONSTRAINT "proposals_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "campaign_locations" ADD CONSTRAINT "campaign_locations_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "decisions" ADD CONSTRAINT "decisions_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "campaigns"
    ADD CONSTRAINT "valid_content_revision" CHECK ("content_revision" BETWEEN 1 AND "revision"),
    ADD CONSTRAINT "valid_approved_revision" CHECK ("approved_revision" BETWEEN 1 AND "content_revision");

ALTER TABLE "decisions" ADD CONSTRAINT "positive_decision_revision" CHECK ("content_revision" > 0);
ALTER TABLE "command_receipts" ADD CONSTRAINT "positive_result_revision" CHECK ("result_revision" > 0);
ALTER TABLE "campaign_locations" ADD CONSTRAINT "nonnegative_position" CHECK ("position" >= 0);
