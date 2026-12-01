import { z } from "zod";

export const roleKeySchema = z.enum([
  "OWNER",
  "ADMIN",
  "MODERATOR",
  "MEMBER",
  "GUEST",
]);

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional(),
  visibility: z.enum(["PUBLIC", "PRIVATE"]).default("PRIVATE"),
  joinPolicy: z.enum(["APPROVAL_REQUIRED", "OPEN"]).default("APPROVAL_REQUIRED"),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/)
    .min(3)
    .max(50)
    .optional(),
});

export const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(500).optional(),
  visibility: z.enum(["PUBLIC", "PRIVATE"]).optional(),
  joinPolicy: z.enum(["APPROVAL_REQUIRED", "OPEN"]).optional(),
  isArchived: z.boolean().optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
});

export const transferOwnershipSchema = z.object({
  newOwnerId: z.string().uuid(),
});

export const createInvitationSchema = z.object({
  email: z.string().email().optional(),
  role: roleKeySchema.exclude(["OWNER"]).default("MEMBER"),
  clusterId: z.string().uuid().optional(),
  maxUses: z.number().int().min(1).max(100).default(1),
  expiresInHours: z.number().int().min(1).max(720).default(168),
});

export const updateMemberRoleSchema = z.object({
  userId: z.string().uuid(),
  role: roleKeySchema.exclude(["OWNER"]),
});

export const addMemberDirectSchema = z.object({
  email: z.string().email(),
  role: roleKeySchema.exclude(["OWNER"]).default("MEMBER"),
});

export const createClusterSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(400).optional(),
  isPrivate: z.boolean().default(false),
});

export const updateClusterSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(400).optional(),
  isPrivate: z.boolean().optional(),
  isArchived: z.boolean().optional(),
});

export const clusterMemberSchema = z.object({
  userId: z.string().uuid(),
  role: roleKeySchema.exclude(["OWNER"]).default("MEMBER"),
});
