-- Client calls, texts, voicemails and emails for the Run Sheet's client-comms rows (Tom, 2026-12-31).
CREATE TABLE "ClientComm" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT '',
    "party" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "preview" TEXT NOT NULL DEFAULT '',
    "ref" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientComm_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ClientComm_brandId_party_at_idx" ON "ClientComm"("brandId", "party", "at");

CREATE UNIQUE INDEX "ClientComm_brandId_externalId_key" ON "ClientComm"("brandId", "externalId");

ALTER TABLE "ClientComm" ADD CONSTRAINT "ClientComm_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "ClientComm" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClientComm" FORCE ROW LEVEL SECURITY;
CREATE POLICY client_comm_brand_context ON "ClientComm"
  USING ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''))
  WITH CHECK ("brandId" = NULLIF(current_setting('app.current_brand_id', true), ''));
