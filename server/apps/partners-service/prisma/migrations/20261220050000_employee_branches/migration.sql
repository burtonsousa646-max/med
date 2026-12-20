-- CreateTable
CREATE TABLE "branches" (
    "id" UUID NOT NULL,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branch_regions" (
    "region_id" TEXT NOT NULL,
    "branch_id" UUID NOT NULL,

    CONSTRAINT "branch_regions_pkey" PRIMARY KEY ("region_id","branch_id")
);

-- CreateTable
CREATE TABLE "employee_branch_assignments" (
    "idempotency_key" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "revision" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_branch_assignments_pkey" PRIMARY KEY ("idempotency_key")
);

-- CreateIndex
CREATE UNIQUE INDEX "employee_branch_assignments_employee_id_revision_key" ON "employee_branch_assignments"("employee_id", "revision");

-- AddForeignKey
ALTER TABLE "branch_regions" ADD CONSTRAINT "branch_regions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_branch_assignments" ADD CONSTRAINT "employee_branch_assignments_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "user_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_branch_assignments" ADD CONSTRAINT "employee_branch_assignments_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_branch_assignments" ADD CONSTRAINT "employee_branch_assignments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
