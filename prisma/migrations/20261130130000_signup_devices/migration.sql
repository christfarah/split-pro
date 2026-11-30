ALTER TABLE "public"."SignupRequest" ADD COLUMN "submittedAt" TIMESTAMP(3);

CREATE TABLE "public"."SignupDevice" (
    "tokenHash" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "subscription" TEXT,
    CONSTRAINT "SignupDevice_pkey" PRIMARY KEY ("tokenHash"),
    CONSTRAINT "SignupDevice_email_fkey" FOREIGN KEY ("email") REFERENCES "public"."SignupRequest"("email") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "SignupDevice_email_expiresAt_idx" ON "public"."SignupDevice"("email", "expiresAt");
