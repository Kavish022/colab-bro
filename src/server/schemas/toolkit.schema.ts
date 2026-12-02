import { z } from "zod";
import { taskTitleSchema } from "@/lib/tasks/validation";

export const createTaskSchema = z.object({
  title: taskTitleSchema,
  description: z.string().trim().max(2000).optional(),
  clusterId: z.string().uuid().optional(),
  assigneeId: z.string().uuid().nullable().optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]).default("TODO"),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  dueDate: z.string().datetime().nullable().optional(),
});

export const updateTaskSchema = z.object({
  title: taskTitleSchema.optional(),
  description: z.string().trim().max(2000).optional(),
  assigneeId: z.string().uuid().nullable().optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  isPinned: z.boolean().optional(),
  dueDate: z.string().datetime().nullable().optional(),
});

export const createSnippetSchema = z.object({
  title: z.string().trim().min(1).max(160),
  language: z.string().trim().min(1).max(40).default("typescript"),
  code: z.string().min(1).max(50000),
  clusterId: z.string().uuid().optional(),
});

export const updateSnippetSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  language: z.string().trim().min(1).max(40).optional(),
  code: z.string().min(1).max(50000).optional(),
  isPinned: z.boolean().optional(),
});

export const createWhiteboardSchema = z.object({
  title: z.string().trim().min(1).max(160).default("Shared Whiteboard"),
  clusterId: z.string().uuid().optional(),
});

export const updateWhiteboardSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  elements: z.array(z.record(z.string(), z.unknown())).optional(),
  isPinned: z.boolean().optional(),
});

export const notificationPrefSchema = z.object({
  muted: z.boolean().optional(),
  muteMentions: z.boolean().optional(),
  muteTasks: z.boolean().optional(),
  muteDocs: z.boolean().optional(),
});
