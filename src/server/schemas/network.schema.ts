import { z } from "zod";

export const workspaceJoinRequestSchema = z.object({
  message: z.string().trim().max(300).optional(),
});

export const reviewWorkspaceJoinRequestSchema = z.object({
  requestId: z.string().uuid(),
  decision: z.enum(["APPROVED", "REJECTED"]),
});

export const sendConnectionSchema = z.object({
  addresseeId: z.string().uuid(),
  note: z.string().trim().max(240).optional(),
});

export const respondConnectionSchema = z.object({
  connectionId: z.string().uuid(),
  decision: z.enum(["ACCEPTED", "DECLINED"]),
});

export const cancelConnectionSchema = z.object({
  connectionId: z.string().uuid(),
});

export const sendDirectMessageSchema = z.object({
  text: z.string().trim().min(1).max(4000),
});
