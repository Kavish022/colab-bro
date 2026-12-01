import { z } from "zod";

export const createChannelSchema = z.object({
  name: z.string().trim().min(1).max(60),
  topic: z.string().trim().max(240).optional(),
  type: z.enum(["PUBLIC", "PRIVATE"]).default("PUBLIC"),
  isRestricted: z.boolean().default(false),
  clusterId: z.string().uuid().optional(),
});

export const createDirectChannelSchema = z.object({
  targetUserId: z.string().uuid(),
});

export const sendMessageSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  parentId: z.string().uuid().optional(),
  clientMessageId: z.string().trim().min(1).max(120).optional(),
  mentions: z.array(z.string().uuid()).max(20).optional(),
  attachmentIds: z.array(z.string().uuid()).max(10).optional(),
});

export const editMessageSchema = z.object({
  text: z.string().trim().min(1).max(4000),
});

export const toggleReactionSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});

export const pinMessageSchema = z.object({
  isPinned: z.boolean(),
});

export const readReceiptSchema = z.object({
  messageIds: z.array(z.string().uuid()).min(1).max(100),
});

export const updateChannelPermissionsSchema = z.object({
  userId: z.string().uuid(),
  overrides: z.record(
    z.enum([
      "message:send",
      "call:join",
      "screen:share",
      "member:invite",
      "channel:manage",
      "message:moderate",
    ]),
    z.boolean()
  ),
});

export const reviewJoinRequestSchema = z.object({
  requestId: z.string().uuid(),
  decision: z.enum(["APPROVED", "REJECTED"]),
});
