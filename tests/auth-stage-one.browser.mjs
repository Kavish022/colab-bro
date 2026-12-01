import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local", quiet: true });
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const base = process.env.AUTH_PREVIEW_URL ?? "http://localhost:3000";
const origin = new URL(base).origin;
const supabaseHost = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname;
const cookieName = `sb-${supabaseHost.split(".")[0]}-auth-token`;
const user = {
  id: "11111111-1111-4111-8111-111111111111", email: "auth-review@example.test",
  aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {},
  email_confirmed_at: new Date().toISOString(), identities: [], created_at: new Date().toISOString(),
};
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600, aud: "authenticated", role: "authenticated" })}.test-signature`;
const session = { user, access_token: token, refresh_token: "test-refresh-token", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600 };
const invitation = "/invite/review-token?source=email";
const screenshots = resolve(".next/auth-review");
await mkdir(screenshots, { recursive: true });
const browser = await chromium.launch({ headless: true });
let passed = 0;

async function scenario(name, action, { signedIn = false, mobile = false } = {}) {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 } });
  const state = { requests: [], abortAuth: false, unconfirmed: false, rejectPassword: false, expiredSession: false, stubCallback: false, callbackRequests: 0 };
  if (signedIn) await context.addCookies([{ name: cookieName, value: `base64-${encode(session)}`, url: origin }]);
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === supabaseHost && url.pathname.startsWith("/auth/v1/")) {
      state.requests.push({ path: url.pathname, method: request.method(), query: url.searchParams, body: request.postDataJSON() });
      if (state.abortAuth) return route.abort();
      if (url.pathname.endsWith("/token")) return route.fulfill({ status: 400, json: { error_code: state.unconfirmed ? "email_not_confirmed" : "invalid_credentials", msg: state.unconfirmed ? "Email not confirmed" : "Invalid login credentials" } });
      if (url.pathname.endsWith("/user")) {
        if (request.method() === "PUT" && state.expiredSession) return route.fulfill({ status: 401, json: { error_code: "session_not_found", msg: "Session expired" } });
        if (request.method() === "PUT" && state.rejectPassword) return route.fulfill({ status: 422, json: { error_code: "weak_password", msg: "Password does not meet the account policy" } });
        return route.fulfill({ json: user });
      }
      if (url.pathname.endsWith("/signup")) return route.fulfill({ json: { user, session: null } });
      return route.fulfill({ json: {} });
    }
    if (url.origin === origin) {
      if (url.pathname === "/auth/callback" && state.stubCallback) {
        state.callbackRequests += 1;
        const target = new URL("/reset-password", origin);
        target.searchParams.set("redirect", url.searchParams.get("next") ?? "/");
        await context.addCookies([{ name: cookieName, value: `base64-${encode(session)}`, url: origin }]);
        return route.fulfill({ status: 303, headers: { location: target.toString() }, body: "" });
      }
      if (url.pathname.startsWith("/socket.io")) return route.abort();
      // Test sessions are client-only: never forward them to the real provider/database.
      const headers = { ...request.headers() };
      delete headers.cookie;
      return route.continue({ headers });
    }
    return route.abort();
  });
  await context.routeWebSocket(/.*/, (socket) => {
    const url = new URL(socket.url());
    if (url.host === new URL(base).host && url.pathname.startsWith("/_next/")) socket.connectToServer();
    else socket.close();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  try {
    await action(page, state);
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}; path=${new URL(page.url()).pathname}; alerts=${JSON.stringify(await page.getByRole("alert").allTextContents())}`);
    await page.screenshot({ path: resolve(screenshots, "auth-failure.png"), fullPage: true });
    throw error;
  } finally {
    await context.close();
  }
}

const openLogin = async (page, extra = "") => {
  await page.goto(`${base}/login?redirect=${encodeURIComponent(invitation)}${extra}`);
  if (!extra) {
    // Wait for interactive hydration, not just server-rendered form fields.
    await page.getByRole("button", { name: "Sign Up", exact: true }).click();
    await page.getByRole("heading", { name: "Create your account" }).waitFor();
    await page.getByRole("button", { name: "Sign In", exact: true }).first().click();
    await page.getByRole("heading", { name: "Welcome back" }).waitFor();
  }
};
try {
  await scenario("invitation context and mobile login controls", async (page) => {
    await openLogin(page);
    await page.getByText("Sign in or create an account to accept your workspace invitation.").waitFor();
    await page.getByLabel("Email Address").fill(user.email);
    await page.getByLabel(/^Password/).fill("incorrect-password");
    await page.getByRole("button", { name: "Sign In", exact: true }).last().click();
    await page.getByRole("alert").filter({ hasText: "Invalid login credentials" }).waitFor();
    assert.equal(await page.getByLabel("Email Address").inputValue(), user.email);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: resolve(screenshots, "mobile-login.png"), fullPage: true });
  }, { mobile: true });

  await scenario("signup confirmation retains invitation and offers resend", async (page, state) => {
    await openLogin(page);
    await page.getByRole("button", { name: "Sign Up", exact: true }).click();
    await page.getByLabel("Full Name").fill("Auth Review");
    await page.getByLabel("Email Address").fill(user.email);
    await page.getByLabel(/^Password/).fill("review-password-123");
    await page.getByRole("button", { name: "Create Account", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Account created" }).waitFor();
    const signup = state.requests.find((request) => request.path.endsWith("/signup"));
    assert.equal(new URL(signup.query.get("redirect_to")).searchParams.get("next"), invitation);
    await page.getByRole("button", { name: "Resend confirmation email", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: "Resend Confirmation Email", exact: true }).isDisabled(), true);
  });

  await scenario("unconfirmed login opens confirmation resend", async (page, state) => {
    state.unconfirmed = true;
    await openLogin(page);
    await page.getByLabel("Email Address").fill(user.email);
    await page.getByLabel(/^Password/).fill("review-password-123");
    await page.getByRole("button", { name: "Sign In", exact: true }).last().click();
    await page.getByRole("heading", { name: "Confirm your email" }).waitFor();
    assert.equal(await page.getByLabel("Email Address").inputValue(), user.email);
  });

  await scenario("confirmation resend submits one email request and enforces cooldown", async (page, state) => {
    await openLogin(page, "&mode=resend");
    await page.getByRole("heading", { name: "Confirm your email" }).waitFor();
    await page.getByLabel("Email Address").fill(user.email);
    await page.getByRole("button", { name: "Resend Confirmation Email", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "new confirmation email" }).waitFor();
    const requests = state.requests.filter((request) => request.path.endsWith("/resend"));
    assert.equal(requests.length, 1);
    assert.equal(new URL(requests[0].query.get("redirect_to")).searchParams.get("next"), invitation);
    assert.equal(await page.getByRole("button", { name: "Resend Confirmation Email", exact: true }).isDisabled(), true);
  });

  await scenario("reset email routes through recovery and keeps invitation context", async (page, state) => {
    await openLogin(page, "&mode=forgot");
    await page.getByRole("heading", { name: "Reset your password" }).waitFor();
    await page.getByLabel("Email Address").fill(user.email);
    await page.getByRole("button", { name: "Send Reset Link" }).click();
    await page.getByRole("status").filter({ hasText: "If an account exists" }).waitFor();
    const recovery = state.requests.find((request) => request.path.endsWith("/recover"));
    const callback = new URL(recovery.query.get("redirect_to"));
    assert.equal(callback.searchParams.get("flow"), "recovery");
    assert.equal(callback.searchParams.get("next"), invitation);
  });

  await scenario("network failure keeps entered login information and permits retry", async (page, state) => {
    state.abortAuth = true;
    await openLogin(page);
    await page.getByLabel("Email Address").fill(user.email);
    await page.getByLabel(/^Password/).fill("review-password-123");
    await page.getByRole("button", { name: "Sign In", exact: true }).last().click();
    await page.getByRole("alert").filter({ hasText: "Unable to connect" }).waitFor();
    assert.equal(await page.getByLabel("Email Address").inputValue(), user.email);
    assert.equal(await page.getByLabel(/^Password/).inputValue(), "review-password-123");
    assert.equal(await page.getByRole("button", { name: "Sign In", exact: true }).last().isEnabled(), true);
  });

  await scenario("missing recovery session offers a new link with the same destination", async (page) => {
    await page.goto(`${base}/reset-password?redirect=${encodeURIComponent(invitation)}`);
    await page.getByRole("alert").filter({ hasText: "reset link" }).waitFor();
    const link = page.getByRole("link", { name: "Request a new reset link" });
    const target = new URL(await link.getAttribute("href"), base);
    assert.equal(target.searchParams.get("redirect"), invitation);
    assert.equal(target.searchParams.get("mode"), "forgot");
    assert.equal(await page.getByLabel(/^New password/).count(), 0);
  });

  await scenario("expired recovery stays invalid even with an existing session", async (page) => {
    await page.goto(`${base}/reset-password?error=Link%20expired&redirect=${encodeURIComponent(invitation)}`);
    await page.getByRole("alert").filter({ hasText: "reset link is invalid or has expired" }).waitFor();
    await page.getByRole("link", { name: "Request a new reset link" }).waitFor();
    assert.equal(await page.getByLabel(/^New password/).count(), 0);
  }, { signedIn: true });

  await scenario("password mismatch does not submit and successful reset preserves destination", async (page, state) => {
    await page.goto(`${base}/reset-password?redirect=${encodeURIComponent(invitation)}`);
    await page.getByLabel(/^New password/).fill("review-password-123");
    await page.getByLabel("Confirm new password").fill("different-password");
    await page.getByRole("button", { name: "Update password" }).click();
    await page.getByRole("alert").filter({ hasText: "Passwords do not match" }).waitFor();
    assert.equal(state.requests.filter((request) => request.method === "PUT").length, 0);
    await page.getByLabel("Confirm new password").fill("review-password-123");
    await page.screenshot({ path: resolve(screenshots, "password-reset.png"), fullPage: true });
    await page.getByRole("button", { name: "Update password" }).click();
    await page.getByRole("heading", { name: "Password updated" }).waitFor();
    assert.equal(await page.getByRole("link", { name: "Continue to workspace" }).getAttribute("href"), invitation);
    assert.equal(state.requests.find((request) => request.method === "PUT").body.password, "review-password-123");
  }, { signedIn: true });

  await scenario("password policy rejection keeps the form recoverable", async (page, state) => {
    state.rejectPassword = true;
    await page.goto(`${base}/reset-password`);
    await page.getByLabel(/^New password/).fill("review-password-123");
    await page.getByLabel("Confirm new password").fill("review-password-123");
    await page.getByRole("button", { name: "Update password" }).click();
    await page.getByRole("alert").filter({ hasText: "Password does not meet" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Update password" }).isEnabled(), true);
    assert.equal(await page.getByLabel(/^New password/).inputValue(), "review-password-123");
  }, { signedIn: true });

  await scenario("a session expiring during password entry offers a fresh recovery link", async (page, state) => {
    state.expiredSession = true;
    await page.goto(`${base}/reset-password?redirect=${encodeURIComponent(invitation)}`);
    await page.getByLabel(/^New password/).fill("review-password-123");
    await page.getByLabel("Confirm new password").fill("review-password-123");
    await page.getByRole("button", { name: "Update password" }).click();
    await page.getByRole("link", { name: "Request a new reset link" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Update password" }).count(), 0);
  }, { signedIn: true });

  for (const path of ["/login", "/", "/auth/callback"]) {
    await scenario(`legacy recovery email landing at ${path} opens the reset form`, async (page, state) => {
      const fragment = new URLSearchParams({ access_token: token, refresh_token: "test-refresh-token", type: "recovery", expires_in: "3600", token_type: "bearer" });
      await page.goto(`${base}${path}#${fragment}`);
      await page.getByLabel(/^New password/).waitFor();
      assert.equal(new URL(page.url()).pathname, "/reset-password");
      assert.equal(new URL(page.url()).hash, "");
      assert.equal(state.requests.some((request) => request.path.endsWith("/token")), false);
      await page.getByLabel(/^New password/).fill("recovered-password-123");
      await page.getByLabel("Confirm new password").fill("recovered-password-123");
      await page.getByRole("button", { name: "Update password" }).click();
      await page.getByRole("heading", { name: "Password updated" }).waitFor();
    });
  }

  await scenario("Site URL code fallback reaches the callback and then the reset form", async (page, state) => {
    state.stubCallback = true;
    // Inspect the real proxy redirect separately: browser route interception does not
    // re-run for every hop in a server redirect chain. Only the callback is stubbed.
    const response = await page.request.get(`${base}/?code=test-recovery-code&type=recovery&next=${encodeURIComponent(invitation)}`, { maxRedirects: 0 });
    assert.equal(response.status(), 307);
    const callback = new URL(response.headers().location, base);
    assert.equal(callback.pathname, "/auth/callback");
    assert.equal(callback.searchParams.get("flow"), "recovery");
    await page.goto(callback.toString());
    await page.getByLabel(/^New password/).waitFor();
    assert.equal(new URL(page.url()).pathname, "/reset-password");
    assert.equal(new URL(page.url()).searchParams.get("redirect"), invitation);
    assert.equal(state.callbackRequests, 1);
  });

  await scenario("expired recovery fragment opens reset recovery instead of ordinary login", async (page) => {
    await page.goto(`${base}/login#error=access_denied&error_code=otp_expired&type=recovery`);
    await page.getByRole("link", { name: "Request a new reset link" }).waitFor();
    assert.equal(new URL(page.url()).pathname, "/reset-password");
    assert.equal(new URL(page.url()).hash, "");
    assert.equal(await page.getByLabel(/^New password/).count(), 0);
  });
  console.log(`Browser verification: ${passed} scenarios passed. All provider requests were mocked.`);
} finally {
  await browser.close();
}
