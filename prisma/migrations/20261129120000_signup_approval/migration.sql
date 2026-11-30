CREATE TABLE "public"."SignupRequest" (
    "email" TEXT NOT NULL,
    "googleSubject" TEXT,
    "name" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" TIMESTAMP(3),

    CONSTRAINT "SignupRequest_pkey" PRIMARY KEY ("email")
);

CREATE UNIQUE INDEX "SignupRequest_googleSubject_key" ON "public"."SignupRequest"("googleSubject");
