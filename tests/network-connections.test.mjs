import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { NextRequest, NextResponse } from "next/server.js";
import * as schemas from "../src/server/schemas/network.schema.ts";

const require = createRequire(import.meta.url);
const sender = "11111111-1111-4111-8111-111111111111";
const recipient = "22222222-2222-4222-8222-222222222222";
const id = "33333333-3333-4333-8333-333333333333";
class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }

function load(path, mocks) {
  const module = { exports: {} };
  const code = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code, { module, exports: module.exports, console, require: (name) => {
    if (name in mocks) return mocks[name];
    if (name.startsWith("@/")) throw new Error(`Unmocked dependency ${name}`);
    return require(name);
  } }, { filename: path });
  return module.exports;
}

function harness({ status = "PENDING", missing = false, acceptedDuringDelete = false, actor = sender } = {}) {
  const state = { connection: missing ? null : { id, requesterId: sender, addresseeId: recipient, status }, deletes: [], events: [], reads: 0 };
  const prisma = { userConnection: {
    findUnique: async () => { state.reads += 1; return state.connection; },
    deleteMany: async ({ where }) => {
      state.deletes.push(where);
      if (acceptedDuringDelete && state.connection) state.connection.status = "ACCEPTED";
      if (state.connection && where.id === state.connection.id && where.requesterId === state.connection.requesterId && where.status === state.connection.status) {
        state.connection = null;
        return { count: 1 };
      }
      return { count: 0 };
    },
  } };
  const { networkRepository } = load("src/server/repositories/network.repo.ts", { "@/lib/prisma": { prisma } });
  const { networkService } = load("src/server/services/network.service.ts", {
    "@/lib/prisma": { prisma },
    "@/server/middleware/core-auth": { ApiError },
    "@/server/repositories/network.repo": { networkRepository },
    "@/server/services/outbox.service": {},
    "@/server/realtime/emitter": { realtimeEmitter: { toUser: (...args) => state.events.push(args) } },
  });
  const middleware = {
    requireUser: async () => { if (!actor) throw new ApiError(401, "Unauthorized"); return { id: actor }; },
    handleApiError: (error) => NextResponse.json({ error: error.message }, { status: error.status ?? 500 }),
    ApiError,
  };
  const { parseBody } = load("src/server/controllers/parse.ts", { "@/server/middleware/auth": middleware });
  const { DELETE } = load("src/app/api/network/connections/route.ts", {
    "@/server/middleware/auth": middleware,
    "@/server/controllers/parse": { parseBody },
    "@/server/schemas/network.schema": schemas,
    "@/server/repositories/network.repo": { networkRepository },
    "@/server/services/network.service": { networkService },
  });
  return { state, service: networkService, remove: (body) => DELETE(new NextRequest("https://app.test/api/network/connections", { method: "DELETE", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } })) };
}

test("sender can cancel a pending request and both users receive a network update", async () => {
  const h = harness();
  await h.service.cancelConnectionRequest(sender, id);
  assert.equal(h.state.connection, null);
  assert.deepEqual(JSON.parse(JSON.stringify(h.state.deletes)), [{ id, requesterId: sender, status: "PENDING" }]);
  assert.deepEqual(h.state.events.map((event) => [event[0], event[1]]), [[sender, "network:updated"], [recipient, "network:updated"]]);
});

test("recipient and unrelated users cannot cancel someone else's request", async () => {
  for (const actor of [recipient, "44444444-4444-4444-8444-444444444444"]) {
    const h = harness();
    await assert.rejects(h.service.cancelConnectionRequest(actor, id), (error) => error.status === 403);
    assert.equal(h.state.connection.status, "PENDING");
    assert.equal(h.state.deletes.length, 0);
    assert.equal(h.state.events.length, 0);
  }
});

test("accepted and declined connections cannot be removed with cancel request", async () => {
  for (const status of ["ACCEPTED", "DECLINED"]) {
    const h = harness({ status });
    await assert.rejects(h.service.cancelConnectionRequest(sender, id), (error) => error.status === 409);
    assert.equal(h.state.connection.status, status);
    assert.equal(h.state.deletes.length, 0);
  }
});

test("a request accepted during cancellation is preserved by the guarded delete", async () => {
  const h = harness({ acceptedDuringDelete: true });
  await assert.rejects(h.service.cancelConnectionRequest(sender, id), (error) => error.status === 409);
  assert.equal(h.state.connection.status, "ACCEPTED");
  assert.equal(h.state.events.length, 0);
});

test("a missing request returns not found without sending cancellation updates", async () => {
  const h = harness({ missing: true });
  await assert.rejects(h.service.cancelConnectionRequest(sender, id), (error) => error.status === 404);
  assert.equal(h.state.deletes.length, 0);
  assert.equal(h.state.events.length, 0);
});

test("DELETE authenticates the caller instead of trusting a supplied requester id", async () => {
  const unauthorized = harness({ actor: null });
  assert.equal((await unauthorized.remove({ connectionId: id })).status, 401);
  assert.equal(unauthorized.state.reads, 0);
  const recipientAttempt = harness({ actor: recipient });
  assert.equal((await recipientAttempt.remove({ connectionId: id, requesterId: sender })).status, 403);
  assert.equal(recipientAttempt.state.deletes.length, 0);
});

test("DELETE rejects invalid input and returns a confirmed cancellation for the sender", async () => {
  const h = harness();
  assert.equal((await h.remove({ connectionId: "invalid" })).status, 400);
  assert.equal(h.state.reads, 0);
  const response = await h.remove({ connectionId: id });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { cancelled: true, connectionId: id });
  assert.equal(h.state.connection, null);
});
