-- CreateEnum
CREATE TYPE "JoinRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ChannelInviteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PROCESSED', 'FAILED');

-- CreateEnum
CREATE TYPE "CallProviderType" AS ENUM ('WEBRTC_MESH', 'LIVEKIT_SFU');

-- AlterTable
ALTER TABLE "channels" ADD COLUMN     "is_restricted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "last_sequence" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "client_message_id" TEXT,
ADD COLUMN     "sequence" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "channel_members" (
    "id" UUID NOT NULL,
    "channel_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "permissions_override" JSONB NOT NULL DEFAULT '{}',
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "channel_join_requests" (
    "id" UUID NOT NULL,
    "channel_id" UUID NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "reviewed_by_id" UUID,
    "status" "JoinRequestStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMP(3),

    CONSTRAINT "channel_join_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "channel_invitations" (
    "id" UUID NOT NULL,
    "channel_id" UUID NOT NULL,
    "invited_by_id" UUID NOT NULL,
    "invited_user_id" UUID,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "status" "ChannelInviteStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "event_type" TEXT NOT NULL,
    "workspace_id" UUID,
    "aggregate_id" TEXT,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "call_sessions" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "channel_id" UUID NOT NULL,
    "started_by_id" UUID NOT NULL,
    "provider" "CallProviderType" NOT NULL DEFAULT 'WEBRTC_MESH',
    "active_count" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),

    CONSTRAINT "call_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "channel_members_user_id_idx" ON "channel_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "channel_members_channel_id_user_id_key" ON "channel_members"("channel_id", "user_id");

-- CreateIndex
CREATE INDEX "channel_join_requests_channel_id_status_idx" ON "channel_join_requests"("channel_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "channel_join_requests_channel_id_requested_by_id_key" ON "channel_join_requests"("channel_id", "requested_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "channel_invitations_token_hash_key" ON "channel_invitations"("token_hash");

-- CreateIndex
CREATE INDEX "channel_invitations_channel_id_status_idx" ON "channel_invitations"("channel_id", "status");

-- CreateIndex
CREATE INDEX "outbox_events_status_created_at_idx" ON "outbox_events"("status", "created_at");

-- CreateIndex
CREATE INDEX "call_sessions_channel_id_ended_at_idx" ON "call_sessions"("channel_id", "ended_at");

-- CreateIndex
CREATE INDEX "messages_channel_id_sequence_idx" ON "messages"("channel_id", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "messages_channel_id_client_message_id_key" ON "messages"("channel_id", "client_message_id");

-- AddForeignKey
ALTER TABLE "channel_members" ADD CONSTRAINT "channel_members_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_members" ADD CONSTRAINT "channel_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_members" ADD CONSTRAINT "channel_members_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_join_requests" ADD CONSTRAINT "channel_join_requests_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_join_requests" ADD CONSTRAINT "channel_join_requests_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_join_requests" ADD CONSTRAINT "channel_join_requests_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_invitations" ADD CONSTRAINT "channel_invitations_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_invitations" ADD CONSTRAINT "channel_invitations_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_invitations" ADD CONSTRAINT "channel_invitations_invited_user_id_fkey" FOREIGN KEY ("invited_user_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_sessions" ADD CONSTRAINT "call_sessions_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_sessions" ADD CONSTRAINT "call_sessions_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_sessions" ADD CONSTRAINT "call_sessions_started_by_id_fkey" FOREIGN KEY ("started_by_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Seed channel & media permissions
INSERT INTO "permissions" ("id", "key", "description")
VALUES
  ('00000000-0000-0000-0001-000000000013', 'call:join', 'Join voice and video calls in permitted channels'),
  ('00000000-0000-0000-0001-000000000014', 'screen:share', 'Share screen during active collaboration calls'),
  ('00000000-0000-0000-0001-000000000015', 'channel:discover', 'Discover public and restricted workspace channels')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("id", "role_id", "permission_id")
SELECT gen_random_uuid(), r."id", p."id"
FROM "roles" r
CROSS JOIN "permissions" p
WHERE
  (p."key" IN ('call:join', 'screen:share', 'channel:discover') AND r."key" IN ('OWNER', 'ADMIN', 'MODERATOR', 'MEMBER'))
  OR (p."key" = 'call:join' AND r."key" = 'GUEST')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

-- Backfill monotonic sequence numbers on existing channel messages
WITH numbered AS (
  SELECT "id", "channel_id",
         ROW_NUMBER() OVER (PARTITION BY "channel_id" ORDER BY "created_at" ASC, "id" ASC) AS seq
  FROM "messages"
  WHERE "channel_id" IS NOT NULL AND "sequence" = 0
)
UPDATE "messages" m
SET "sequence" = n.seq
FROM numbered n
WHERE m."id" = n."id";

UPDATE "channels" c
SET "last_sequence" = COALESCE(
  (SELECT MAX(m."sequence") FROM "messages" m WHERE m."channel_id" = c."id"),
  0
);
