import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { NextRequest, NextResponse } from "next/server.js";
import { taskTitleSchema } from "../src/lib/tasks/validation.ts";
import { createTaskSchema, updateTaskSchema } from "../src/server/schemas/toolkit.schema.ts";

const require = createRequire(import.meta.url);
const userId = "11111111-1111-4111-8111-111111111111";
const workspaceId = "22222222-2222-4222-8222-222222222222";
const assigneeId = "33333333-3333-4333-8333-333333333333";
class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }

function load(path, mocks) {
  const module = { exports: {} };
  const code = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code, { module, exports: module.exports, console, require: (name) => {
    if (name in mocks) return mocks[name];
    if (name.startsWith("@/")) throw new Error(`Unmocked dependency: ${name}`);
    return require(name);
  } }, { filename: path });
  return module.exports;
}

function routeHarness({ authenticated = true, forbidden = false } = {}) {
  const calls = [];
  const auth = { ApiError, requireUser: async () => {
    if (!authenticated) throw new ApiError(401, "Unauthorized");
    return { id: userId };
  }, handleApiError: (error) => NextResponse.json({ error: error.message }, { status: error.status ?? 500 }) };
  const { parseBody } = load("src/server/controllers/parse.ts", { "@/server/middleware/auth": auth });
  const route = load("src/app/api/workspaces/[id]/tasks/route.ts", {
    "@/server/middleware/auth": auth,
    "@/server/controllers/parse": { parseBody },
    "@/server/schemas/toolkit.schema": { createTaskSchema, updateTaskSchema },
    "@/server/services/toolkit.service": { toolkitService: { createTask: async (...args) => {
      calls.push(args);
      if (forbidden) throw new ApiError(403, "Missing permission: resource:write");
      return { id: "44444444-4444-4444-8444-444444444444", ...args[2] };
    } } },
  });
  return { calls, post: (body) => route.POST(new NextRequest(`http://app.test/api/workspaces/${workspaceId}/tasks`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }), { params: Promise.resolve({ id: workspaceId }) }) };
}

test("task titles share the same trimmed 1–160 character validation in the board and API", () => {
  for (const title of ["", "   ", "a".repeat(161)]) {
    assert.equal(taskTitleSchema.safeParse(title).success, false);
    assert.equal(createTaskSchema.safeParse({ title }).success, false);
  }
  assert.equal(taskTitleSchema.parse("  Plan release  "), "Plan release");
  assert.equal(createTaskSchema.parse({ title: "a".repeat(160) }).title.length, 160);
});

test("a task may be unassigned; assignees and priorities must be valid", () => {
  const input = createTaskSchema.parse({ title: "Task", assigneeId: null });
  assert.equal(input.assigneeId, null);
  assert.equal(input.status, "TODO");
  assert.equal(input.priority, "MEDIUM");
  assert.equal(createTaskSchema.safeParse({ title: "Task", assigneeId: "" }).success, false);
  assert.equal(createTaskSchema.safeParse({ title: "Task", priority: "invalid" }).success, false);
});

test("POST creates a task with the authenticated user and returns the saved task", async () => {
  const h = routeHarness();
  const res = await h.post({ title: "  Plan release  ", assigneeId: null, priority: "HIGH", creatorId: "spoofed" });
  assert.equal(res.status, 201);
  assert.equal(h.calls[0][0], userId);
  assert.equal(h.calls[0][1], workspaceId);
  assert.equal(h.calls[0][2].title, "Plan release");
  assert.equal(h.calls[0][2].creatorId, undefined);
  assert.equal((await res.json()).task.priority, "HIGH");
});

test("invalid task input returns a validation error without creating anything", async () => {
  const h = routeHarness();
  for (const body of [{ title: " " }, { title: "a".repeat(161) }, { title: "Task", assigneeId: "invalid" }]) {
    const res = await h.post(body);
    assert.equal(res.status, 400);
    assert.ok((await res.json()).error);
  }
  assert.equal(h.calls.length, 0);
});

test("authentication and write-permission failures remain 401 and 403 responses", async () => {
  const signedOut = routeHarness({ authenticated: false });
  assert.equal((await signedOut.post({ title: "Task" })).status, 401);
  assert.equal(signedOut.calls.length, 0);
  assert.equal((await routeHarness({ forbidden: true }).post({ title: "Task" })).status, 403);
});

test("task creation checks write permission and assignee membership before saving", async () => {
  const checks = [];
  const saved = [];
  let rejectUserId = null;
  const { toolkitService } = load("src/server/services/toolkit.service.ts", {
    "@/lib/prisma": { prisma: {} },
    "@/server/middleware/auth": { ApiError, authorizeWorkspaceMember: async (...args) => {
      checks.push(args);
      if (args[0] === rejectUserId) throw new ApiError(403, "Forbidden");
    } },
    "@/server/repositories/toolkit.repo": { toolkitRepository: { createTask: async (data) => {
      saved.push(data); return { id: "task", ...data };
    } } },
    "@/server/services/notification.service": { notificationService: { notify: async () => {} } },
    "@/server/realtime/emitter": { realtimeEmitter: { toWorkspace: () => {} } },
  });
  await toolkitService.createTask(userId, workspaceId, { title: "Task", assigneeId });
  assert.deepEqual(Array.from(checks[0]), [userId, workspaceId, "resource:write"]);
  assert.deepEqual(Array.from(checks[1]), [assigneeId, workspaceId]);
  assert.equal(saved[0].status, "TODO");
  rejectUserId = assigneeId;
  await assert.rejects(toolkitService.createTask(userId, workspaceId, { title: "Invalid assignee", assigneeId }), /Forbidden/);
  assert.equal(saved.length, 1);
  rejectUserId = userId;
  await assert.rejects(toolkitService.createTask(userId, workspaceId, { title: "Blocked" }), /Forbidden/);
  assert.equal(saved.length, 1);
});
