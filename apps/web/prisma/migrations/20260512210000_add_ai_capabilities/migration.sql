-- CreateTable
CREATE TABLE "ai_capability" (
    "key" VARCHAR(64) NOT NULL,
    "tier" INTEGER NOT NULL,
    "default_enabled" BOOLEAN NOT NULL,
    "visibility" VARCHAR(32) NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "ai_capability_pkey" PRIMARY KEY ("key")
);
