-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "networking";

-- CreateEnum
CREATE TYPE "networking"."ConnectionStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');

-- CreateEnum
CREATE TYPE "WorkspaceJoinPolicy" AS ENUM ('APPROVAL_REQUIRED', 'OPEN');

-- AlterTable
ALTER TABLE "workspaces" ADD COLUMN     "join_policy" "WorkspaceJoinPolicy" NOT NULL DEFAULT 'APPROVAL_REQUIRED';

-- CreateTable
CREATE TABLE "networking"."user_connections" (
    "id" UUID NOT NULL,
    "requester_id" UUID NOT NULL,
    "addressee_id" UUID NOT NULL,
    "pair_key" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "status" "networking"."ConnectionStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "networking"."direct_threads" (
    "id" UUID NOT NULL,
    "pair_key" TEXT NOT NULL,
    "user_a_id" UUID NOT NULL,
    "user_b_id" UUID NOT NULL,
    "last_message_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "direct_threads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "networking"."direct_messages" (
    "id" UUID NOT NULL,
    "thread_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "direct_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_join_requests" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "requester_id" UUID NOT NULL,
    "reviewed_by_id" UUID,
    "message" TEXT NOT NULL DEFAULT '',
    "status" "JoinRequestStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMP(3),

    CONSTRAINT "workspace_join_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_connections_pair_key_key" ON "networking"."user_connections"("pair_key");

-- CreateIndex
CREATE INDEX "user_connections_addressee_id_status_idx" ON "networking"."user_connections"("addressee_id", "status");

-- CreateIndex
CREATE INDEX "user_connections_requester_id_status_idx" ON "networking"."user_connections"("requester_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "direct_threads_pair_key_key" ON "networking"."direct_threads"("pair_key");

-- CreateIndex
CREATE INDEX "direct_threads_user_a_id_last_message_at_idx" ON "networking"."direct_threads"("user_a_id", "last_message_at" DESC);

-- CreateIndex
CREATE INDEX "direct_threads_user_b_id_last_message_at_idx" ON "networking"."direct_threads"("user_b_id", "last_message_at" DESC);

-- CreateIndex
CREATE INDEX "direct_messages_thread_id_created_at_idx" ON "networking"."direct_messages"("thread_id", "created_at" ASC);

-- CreateIndex
CREATE INDEX "workspace_join_requests_workspace_id_status_idx" ON "workspace_join_requests"("workspace_id", "status");

-- CreateIndex
CREATE INDEX "workspace_join_requests_requester_id_idx" ON "workspace_join_requests"("requester_id");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_join_requests_workspace_id_requester_id_key" ON "workspace_join_requests"("workspace_id", "requester_id");

-- AddForeignKey
ALTER TABLE "networking"."user_connections" ADD CONSTRAINT "user_connections_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "networking"."user_connections" ADD CONSTRAINT "user_connections_addressee_id_fkey" FOREIGN KEY ("addressee_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "networking"."direct_threads" ADD CONSTRAINT "direct_threads_user_a_id_fkey" FOREIGN KEY ("user_a_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "networking"."direct_threads" ADD CONSTRAINT "direct_threads_user_b_id_fkey" FOREIGN KEY ("user_b_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "networking"."direct_messages" ADD CONSTRAINT "direct_messages_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "networking"."direct_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "networking"."direct_messages" ADD CONSTRAINT "direct_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_join_requests" ADD CONSTRAINT "workspace_join_requests_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_join_requests" ADD CONSTRAINT "workspace_join_requests_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_join_requests" ADD CONSTRAINT "workspace_join_requests_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

