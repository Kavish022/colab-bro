import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { NextRequest } from "next/server.js";
import * as navigation from "../src/lib/auth/navigation.ts";
import * as recovery from "../src/lib/auth/recovery.ts";

const require = createRequire(import.meta.url);
const userId = "11111111-1111-4111-8111-111111111111";
const workspaceId = "22222222-2222-4222-8222-222222222222";
const otherWorkspace = "33333333-3333-4333-8333-333333333333";
const channelId = "44444444-4444-4444-8444-444444444444";
const remembered = JSON.stringify({ userId, workspaceId, channelId });

// Load actual route/service code with provider and database boundaries replaced.
function loadSource(path, mocks) {
  const module = { exports: {} };
  const source = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(source, {
    module, exports: module.exports, URL, URLSearchParams, console,
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-public-key" } },
    require: (name) => {
      if (name in mocks) return mocks[name];
      if (name.startsWith("@/")) throw new Error(`Unmocked dependency: ${name}`);
      return require(name);
    },
  }, { filename: path });
  return module.exports;
}

test("return destinations retain query parameters and fragments through callback and login URLs", () => {
  const destination = `/workspaces/${workspaceId}?channel=${channelId}&view=chat#latest`;
  assert.equal(navigation.getReturnPath(destination), destination);
  assert.equal(new URL(navigation.loginPath(destination), "https://app.test").searchParams.get("redirect"), destination);
  assert.equal(new URL(navigation.authCallbackUrl("https://app.test", destination)).searchParams.get("next"), destination);
});

test("unsafe destinations and authentication loops fall back to application entry", () => {
  for (const path of [undefined, "", "https://evil.test", "//evil.test", "/\\evil.test", "/%5cevil", "/%2f%2fevil", "/%0aevil", "/login?redirect=/login", "/auth/callback", "/reset-password", "/api/workspaces", "/x/../login", "/%ZZ"]) {
    assert.equal(navigation.getReturnPath(path), "/", String(path));
  }
});

test("remembered workspace and channel are used only for the same user with current access", () => {
  const available = [{ id: otherWorkspace }, { id: workspaceId }];
  assert.equal(navigation.workspaceLandingPath(userId, available, remembered), `/workspaces/${workspaceId}?channel=${channelId}`);
  assert.equal(navigation.workspaceLandingPath(userId, [{ id: otherWorkspace }], remembered), `/workspaces/${otherWorkspace}`);
  assert.equal(navigation.workspaceLandingPath("another-user", available, remembered), `/workspaces/${otherWorkspace}`);
});

test("new users and malformed preferences have useful fallbacks", () => {
  assert.equal(navigation.workspaceLandingPath(userId, [], remembered), "/dashboard");
  for (const cookie of ["broken", "{}", "null", '{"workspaceId":"//evil"}', JSON.stringify({ userId, workspaceId, channelId: "bad" })]) {
    assert.equal(navigation.workspaceLandingPath(userId, [{ id: otherWorkspace }], cookie), `/workspaces/${otherWorkspace}`);
  }
});

test("remembered channels must still be visible in the selected workspace", () => {
  assert.equal(navigation.selectInitialChannel([{ id: channelId }], channelId), channelId);
  assert.equal(navigation.selectInitialChannel([{ id: channelId }], "private-channel"), channelId);
  assert.equal(navigation.selectInitialChannel([], channelId), "");
});

test("the browser-encoded workspace preference is decoded correctly by Next request cookies", () => {
  const request = new NextRequest("https://app.test/", { headers: { cookie: `${navigation.WORKSPACE_COOKIE}=${encodeURIComponent(remembered)}` } });
  assert.equal(navigation.workspaceLandingPath(userId, [{ id: workspaceId }], request.cookies.get(navigation.WORKSPACE_COOKIE).value), `/workspaces/${workspaceId}?channel=${channelId}`);
});

function callbackHarness({ exchangeError = null, verifyError = null, redirectType } = {}) {
  const calls = [];
  const { GET } = loadSource("src/app/auth/callback/route.ts", {
    "@/lib/auth/navigation": navigation,
    "@/lib/auth/recovery": recovery,
    "@/lib/supabase/server": { createClient: async () => ({ auth: {
      exchangeCodeForSession: async (...args) => { calls.push(["exchange", ...args]); return { data: { redirectType }, error: exchangeError }; },
      verifyOtp: async (args) => { calls.push(["verify", args]); return { error: verifyError }; },
    } }) },
  });
  return { calls, run: (query, headers) => GET(new NextRequest(`http://internal.test/auth/callback?${new URLSearchParams(query)}`, { headers })) };
}

test("OAuth callback preserves the requested invitation, public origin, and PKCE flow id", async () => {
  const h = callbackHarness();
  const response = await h.run({ code: "test-code", next: "/invite/example?from=email", sb_flow_id: "test-flow" }, { "x-forwarded-host": "app.test", "x-forwarded-proto": "https" });
  assert.equal(response.headers.get("location"), "https://app.test/invite/example?from=email");
  assert.equal(h.calls[0][2].flowId, "test-flow");
});

test("successful callback without an explicit destination resolves the user's workspace", async () => {
  const response = await callbackHarness().run({ code: "test-code" });
  assert.equal(response.headers.get("location"), "http://internal.test/");
});

test("PKCE recovery opens the password form and retains the final destination", async () => {
  for (const options of [{ query: { flow: "recovery" } }, { redirectType: "recovery", query: {} }]) {
    const response = await callbackHarness(options).run({ code: "test-code", next: "/invite/example", ...options.query });
    const target = new URL(response.headers.get("location"));
    assert.equal(target.pathname, "/reset-password");
    assert.equal(target.searchParams.get("redirect"), "/invite/example");
  }
});

test("token-hash confirmation and recovery links use email verification", async () => {
  for (const type of ["signup", "email", "recovery"]) {
    const h = callbackHarness();
    const response = await h.run({ token_hash: "test-hash", type, next: "/invite/example" });
    assert.equal(h.calls[0][0], "verify");
    assert.equal(h.calls[0][1].type, type);
    assert.equal(new URL(response.headers.get("location")).pathname, type === "recovery" ? "/reset-password" : "/invite/example");
  }
});

test("invalid callback links never navigate to an external target or lose invitation context", async () => {
  const h = callbackHarness({ exchangeError: { message: "expired" } });
  const response = await h.run({ code: "bad-code", next: "/invite/example" });
  const target = new URL(response.headers.get("location"));
  assert.equal(target.pathname, "/login");
  assert.equal(target.searchParams.get("redirect"), "/invite/example");
  assert.ok(target.searchParams.get("error"));
  const external = await callbackHarness().run({ code: "test-code", next: "//evil.test" });
  assert.equal(external.headers.get("location"), "http://internal.test/");
});

test("expired recovery and missing callback data offer recovery without consuming another token", async () => {
  const h = callbackHarness();
  const response = await h.run({ flow: "recovery", error_code: "otp_expired", next: "/invite/example" });
  const target = new URL(response.headers.get("location"));
  assert.equal(target.pathname, "/reset-password");
  assert.equal(target.searchParams.get("redirect"), "/invite/example");
  assert.ok(target.searchParams.get("error"));
  const missing = await h.run({ next: "/invite/example" });
  assert.equal(new URL(missing.headers.get("location")).pathname, "/login");
  const wrongType = await h.run({ token_hash: "test-hash", type: "sms" });
  assert.equal(new URL(wrongType.headers.get("location")).pathname, "/login");
  assert.equal(h.calls.length, 0);
});

test("authentication proxy retains a protected link's full query and refreshed cookies", async () => {
  const { proxy } = loadSource("src/proxy.ts", {
    "@/lib/auth/navigation": navigation,
    "@/lib/auth/recovery": recovery,
    "@supabase/ssr": { createServerClient: (_url, _key, options) => ({ auth: { getUser: async () => {
      options.cookies.setAll([{ name: "session-refresh", value: "test-value", options: { path: "/" } }]);
      return { data: { user: null } };
    } } }) },
  });
  const response = await proxy(new NextRequest(`https://app.test/workspaces/${workspaceId}?channel=${channelId}&view=chat`));
  const target = new URL(response.headers.get("location"));
  assert.equal(target.pathname, "/login");
  assert.equal(target.searchParams.get("redirect"), `/workspaces/${workspaceId}?channel=${channelId}&view=chat`);
  assert.equal(response.cookies.get("session-refresh").value, "test-value");
});

test("Site URL code fallbacks are forwarded before the proxy checks a normal login session", async () => {
  const { proxy } = loadSource("src/proxy.ts", {
    "@/lib/auth/navigation": navigation,
    "@/lib/auth/recovery": recovery,
    "@supabase/ssr": { createServerClient: () => { throw new Error("Must exchange the recovery link before normal authentication"); } },
  });
  for (const path of [
    "/?code=test-code&sb_flow_id=test-flow&type=recovery",
    "/login?code=test-code&next=%2Freset-password",
    "/reset-password?code=test-code&redirect=%2Finvite%2Fexample",
    "/?token_hash=test-hash&type=recovery",
  ]) {
    const response = await proxy(new NextRequest(`http://internal.test${path}`, { headers: { "x-forwarded-host": "app.test", "x-forwarded-proto": "https" } }));
    const target = new URL(response.headers.get("location"));
    assert.equal(target.pathname, "/auth/callback");
    assert.equal(target.origin, "https://app.test");
    assert.equal(target.searchParams.get("flow"), "recovery");
    if (path.includes("test-flow")) assert.equal(target.searchParams.get("sb_flow_id"), "test-flow");
    if (path.startsWith("/reset-password")) assert.equal(target.searchParams.get("next"), "/invite/example");
  }
  const invalidReset = await proxy(new NextRequest("https://app.test/reset-password?error=expired&redirect=%2Finvite%2Fexample"));
  assert.equal(invalidReset.headers.get("location"), null);
  assert.equal(invalidReset.headers.get("x-middleware-next"), "1");
});

test("legacy next=/reset-password links stay in recovery even when code exchange fails", async () => {
  for (const exchangeError of [null, { message: "expired" }]) {
    const response = await callbackHarness({ exchangeError }).run({ code: "test-code", next: "/reset-password?redirect=%2Finvite%2Fexample" });
    const target = new URL(response.headers.get("location"));
    assert.equal(target.pathname, "/reset-password");
    assert.equal(target.searchParams.get("redirect"), "/invite/example");
  }
});

test("legacy recovery fragments are handed to the reset page without putting tokens in the query", () => {
  const fragment = "#access_token=test-access&refresh_token=test-refresh&type=recovery";
  const target = new URL(recovery.recoveryLandingPath(new URL(`https://app.test/login?redirect=%2Finvite%2Fexample${fragment}`)), "https://app.test");
  assert.equal(target.pathname, "/reset-password");
  assert.equal(target.searchParams.get("redirect"), "/invite/example");
  assert.equal(target.searchParams.has("access_token"), false);
  assert.equal(target.hash, fragment);
  assert.equal(recovery.recoveryLandingPath(new URL(`https://app.test/reset-password${fragment}`)), null);
  assert.equal(recovery.recoveryLandingPath(new URL("https://app.test/login#access_token=oauth-token&type=bearer")), null);
});

test("fragment sessions are verified before allowing a password update and cleaned from the address", async () => {
  const calls = [];
  const auth = {
    setSession: async (session) => { calls.push(session); return { error: null }; },
    getUser: async () => ({ data: { user: { id: userId } }, error: null }),
  };
  const url = new URL("https://app.test/reset-password?redirect=%2Finvite%2Fexample#access_token=test-access&refresh_token=test-refresh&type=recovery");
  assert.equal(await recovery.verifyRecoverySession(auth, url), null);
  assert.deepEqual(calls, [{ access_token: "test-access", refresh_token: "test-refresh" }]);
  assert.equal(recovery.cleanRecoveryUrl(url), "/reset-password?redirect=%2Finvite%2Fexample");
});

test("bad or incomplete recovery credentials never fall back to an unrelated existing session", async () => {
  let existingSessionChecks = 0;
  const auth = {
    setSession: async () => ({ error: { message: "expired" } }),
    exchangeCodeForSession: async () => ({ error: { message: "invalid" } }),
    verifyOtp: async () => ({ error: { message: "expired" } }),
    getUser: async () => { existingSessionChecks += 1; return { data: { user: { id: userId } }, error: null }; },
  };
  for (const suffix of [
    "#access_token=test-access&refresh_token=test-refresh&type=recovery",
    "#access_token=test-access&type=recovery",
    "#error_code=otp_expired&type=recovery",
    "?code=test-code",
    "?token_hash=test-hash&type=recovery",
    "?token_hash=test-hash&type=email",
  ]) assert.ok(await recovery.verifyRecoverySession(auth, new URL(`https://app.test/reset-password${suffix}`)));
  assert.equal(existingSessionChecks, 0);
});

test("home entry requires authentication and queries only active owned or joined workspaces", async () => {
  let user = null;
  let queried = false;
  const { default: HomePage } = loadSource("src/app/page.tsx", {
    "@/lib/auth/navigation": navigation,
    "@/components/auth/EntryRedirect": { __esModule: true, default: () => null },
    "next/navigation": { redirect: (path) => { throw Object.assign(new Error("redirect"), { path }); } },
    "next/headers": { cookies: async () => ({ get: () => ({ value: remembered }) }) },
    "@/lib/supabase/server": { createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }) },
    "@/lib/prisma": { prisma: { workspace: { findMany: async ({ where }) => {
      queried = true;
      assert.equal(where.isArchived, false);
      assert.equal(where.OR[0].ownerId, userId);
      assert.equal(where.OR[1].members.some.userId, userId);
      return [{ id: otherWorkspace }, { id: workspaceId }];
    } } } },
  });
  assert.equal((await HomePage()).props.to, "/login");
  assert.equal(queried, false);
  user = { id: userId };
  assert.equal((await HomePage()).props.to, `/workspaces/${workspaceId}?channel=${channelId}`);
});

class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }

function invitationHarness({ member = false, clusterMember = false, clusterId = null, uses = 0, maxUses = 1, expired = false, archived = false, revoked = false, email = "test@example.test" } = {}) {
  const state = { member, clusterMember, uses, auditCount: 0 };
  const invitation = { id: "invitation-id", workspaceId, roleId: "member-role", clusterId, maxUses, email, revokedAt: revoked ? new Date() : null, expiresAt: new Date(Date.now() + (expired ? -60000 : 60000)), workspace: { id: workspaceId, isArchived: archived } };
  const prisma = {
    workspaceInvitation: { findUnique: async () => invitation },
    $transaction: async (action) => {
      const before = { ...state };
      try {
        return await action({
          workspaceMember: { createMany: async () => { const count = state.member ? 0 : 1; state.member = true; return { count }; } },
          clusterMember: { createMany: async () => { const count = state.clusterMember ? 0 : 1; state.clusterMember = true; return { count }; } },
          workspaceInvitation: { updateMany: async ({ where }) => {
            assert.equal(where.revokedAt, null);
            assert.equal(where.workspace.isArchived, false);
            const permitted = !invitation.revokedAt && !archived && invitation.expiresAt > where.expiresAt.gt && state.uses < where.usesCount.lt;
            if (permitted) state.uses += 1;
            return { count: permitted ? 1 : 0 };
          } },
        });
      } catch (error) { Object.assign(state, before); throw error; }
    },
  };
  const { workspaceService } = loadSource("src/server/services/workspace.service.ts", {
    "@/lib/prisma": { prisma },
    "@/server/middleware/auth": { ApiError, requireUser: async () => ({ id: userId, email: "test@example.test" }) },
    "@/server/repositories/workspace.repo": {},
    "@/server/repositories/audit.repo": { auditRepository: { record: async () => { state.auditCount += 1; } } },
    "@/server/services/notification.service": {},
    "@/server/services/outbox.service": {},
    "@/server/realtime/emitter": { realtimeEmitter: { toWorkspace() {} } },
    "@/server/realtime/presence": {},
  });
  return { state, accept: () => workspaceService.acceptInvitation("test-token") };
}

test("invitation retries are idempotent and do not consume another use", async () => {
  const h = invitationHarness();
  assert.equal((await h.accept()).workspace.id, workspaceId);
  assert.equal((await h.accept()).workspace.id, workspaceId);
  assert.equal(h.state.uses, 1);
  assert.equal(h.state.auditCount, 1);
});

test("an existing workspace member can accept a cluster invitation exactly once", async () => {
  const h = invitationHarness({ member: true, clusterId: "private-cluster" });
  await h.accept();
  await h.accept();
  assert.equal(h.state.clusterMember, true);
  assert.equal(h.state.uses, 1);
});

test("expired or exhausted invitations roll back any new workspace and cluster access", async () => {
  for (const options of [{ expired: true }, { uses: 1 }, { expired: true, member: true, clusterId: "private-cluster" }]) {
    const h = invitationHarness(options);
    await assert.rejects(h.accept(), (error) => error.status === 410);
    assert.equal(h.state.member, options.member ?? false);
    assert.equal(h.state.clusterMember, false);
    assert.equal(h.state.auditCount, 0);
  }
});

test("archived, revoked, and wrong-email invitations grant no access", async () => {
  for (const [options, status] of [[{ archived: true }, 410], [{ revoked: true }, 404], [{ email: "someone-else@example.test" }, 403]]) {
    const h = invitationHarness(options);
    await assert.rejects(h.accept(), (error) => error.status === status);
    assert.equal(h.state.member, false);
    assert.equal(h.state.uses, 0);
  }
});
