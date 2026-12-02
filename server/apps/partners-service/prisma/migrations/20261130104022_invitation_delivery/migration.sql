-- CreateTable
CREATE TABLE "invitation_deliveries" (
    "invitation_id" UUID NOT NULL,
    "recipient_email" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "link" TEXT NOT NULL,
    "template_version" INTEGER NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'pending',
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL,
    "retry_attempt_id" UUID,
    "lock_owner" UUID,
    "lock_until" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "invitation_deliveries_pkey" PRIMARY KEY ("invitation_id")
);

-- CreateIndex
CREATE INDEX "invitation_deliveries_state_next_attempt_at_lock_until_idx" ON "invitation_deliveries"("state", "next_attempt_at", "lock_until");

-- AddForeignKey
ALTER TABLE "invitation_deliveries" ADD CONSTRAINT "invitation_deliveries_invitation_id_fkey" FOREIGN KEY ("invitation_id") REFERENCES "invitations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
