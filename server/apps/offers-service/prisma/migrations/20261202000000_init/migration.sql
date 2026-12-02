CREATE TABLE "campaigns" (
  "id" UUID PRIMARY KEY,
  "organization_id" UUID NOT NULL
);

CREATE TABLE "campaign_sales_points" (
  "campaign_id" UUID NOT NULL REFERENCES "campaigns"("id") ON DELETE RESTRICT,
  "sales_point_id" UUID NOT NULL,
  PRIMARY KEY ("campaign_id", "sales_point_id")
);

CREATE TABLE "offers" (
  "id" UUID PRIMARY KEY,
  "campaign_id" UUID NOT NULL UNIQUE REFERENCES "campaigns"("id") ON DELETE RESTRICT,
  "source_id" UUID NOT NULL,
  "type" TEXT NOT NULL CHECK ("type" = 'purchase_promo_code'),
  "created_at" TIMESTAMPTZ(6) NOT NULL,
  "starts_at" TIMESTAMPTZ(6) NOT NULL,
  "end_date" DATE,
  "end_instant" TIMESTAMPTZ(6),
  "status" TEXT NOT NULL CHECK ("status" IN ('active', 'stopped')),
  "title" TEXT NOT NULL,
  "subtitle" TEXT,
  "promo_code" TEXT NOT NULL,
  "discount_percent" INTEGER NOT NULL CHECK ("discount_percent" > 0),
  "terms" TEXT NOT NULL,
  "activation_url" TEXT,
  CONSTRAINT "offers_exactly_one_end" CHECK (("end_date" IS NOT NULL) <> ("end_instant" IS NOT NULL))
);

CREATE TABLE "offer_visuals" (
  "id" UUID PRIMARY KEY,
  "offer_id" UUID NOT NULL UNIQUE REFERENCES "offers"("id") ON DELETE RESTRICT,
  "layout" TEXT NOT NULL,
  "background" TEXT NOT NULL,
  "color_scheme" TEXT NOT NULL,
  "logo" TEXT
);
