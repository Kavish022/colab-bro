export const WORKSPACE_COOKIE = "colab-bro-workspace";

const LOCAL_ORIGIN = "https://colab-bro.invalid";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only application destinations can be carried through authentication. */
export function getReturnPath(value: string | null | undefined): string {
  if (!value?.startsWith("/") || /[\\\u0000-\u0020\u007f]/.test(value)) return "/";
  try {
    const url = new URL(value, LOCAL_ORIGIN);
    const pathname = decodeURIComponent(url.pathname);
    if (
      url.origin !== LOCAL_ORIGIN ||
      /[\\\u0000-\u0020\u007f]/.test(pathname) ||
      pathname.startsWith("//") ||
      /^\/(?:login|auth|reset-password|api)(?:\/|$)/i.test(pathname)
    ) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}

export function loginPath(next: string, mode?: "forgot" | "resend"): string {
  const params = new URLSearchParams({ redirect: getReturnPath(next) });
  if (mode) params.set("mode", mode);
  return `/login?${params}`;
}

export function authCallbackUrl(origin: string, next: string, recovery = false): string {
  const url = new URL("/auth/callback", origin);
  url.searchParams.set("next", getReturnPath(next));
  if (recovery) url.searchParams.set("flow", "recovery");
  return url.toString();
}

export type WorkspaceVisit = {
  userId: string;
  workspaceId: string;
  channelId?: string;
};

export function parseWorkspaceVisit(value?: string): WorkspaceVisit | null {
  try {
    const visit = JSON.parse(value ?? "null");
    if (
      !visit || typeof visit !== "object" ||
      !UUID.test(visit.userId) || !UUID.test(visit.workspaceId) ||
      (visit.channelId !== undefined && !UUID.test(visit.channelId))
    ) return null;
    return visit;
  } catch {
    return null;
  }
}

/** The caller supplies only current, non-archived workspace memberships. */
export function workspaceLandingPath(
  userId: string,
  workspaces: Array<{ id: string }>,
  remembered?: string,
): string {
  const visit = parseWorkspaceVisit(remembered);
  if (visit?.userId === userId && workspaces.some((ws) => ws.id === visit.workspaceId)) {
    return `/workspaces/${visit.workspaceId}${visit.channelId ? `?channel=${visit.channelId}` : ""}`;
  }
  return workspaces[0] ? `/workspaces/${workspaces[0].id}` : "/dashboard";
}

export function selectInitialChannel(
  channels: Array<{ id: string }>,
  requested?: string,
): string {
  return channels.find((channel) => channel.id === requested)?.id ?? channels[0]?.id ?? "";
}
