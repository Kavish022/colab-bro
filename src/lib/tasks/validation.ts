import { z } from "zod";

export const TASK_TITLE_MAX_LENGTH = 160;

export const taskTitleSchema = z.string().trim()
  .min(1, "Enter a task title.")
  .max(TASK_TITLE_MAX_LENGTH, `Use ${TASK_TITLE_MAX_LENGTH} characters or fewer for the task title.`);
