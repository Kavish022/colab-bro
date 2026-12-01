"use client";

import { useEffect, useState } from "react";
import { Check, Compass, Loader2, Lock, ShieldCheck, X } from "lucide-react";
import { ModalShell } from "@/components/workspace/Modals";
import type { ChannelPermissionKey, UserBrief } from "@/types/workspace";

interface DiscoveredChannel {
  id: string;
  name: string;
  topic: string;
  type: "PUBLIC" | "PRIVATE";
  isRestricted: boolean;
  memberCount: number;
  isJoined: boolean;
  requestStatus: "PENDING" | "APPROVED" | "REJECTED" | null;
}

export function DiscoverChannelsModal({
  workspaceId,
  onClose,
  onJoined,
}: {
  workspaceId: string;
  onClose: () => void;
  onJoined: (channelId: string) => void;
}) {
  const [channels, setChannels] = useState<DiscoveredChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/channels/discover`);
      if (res.ok) {
        const data = await res.json();
        setChannels(data.channels ?? []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [workspaceId]);

  const handleAction = async (ch: DiscoveredChannel) => {
    setActingId(ch.id);
    try {
      const res = await fetch(`/api/channels/${ch.id}/join`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        if (data.joined) {
          onJoined(ch.id);
          onClose();
        } else {
          await load();
        }
      }
    } finally {
      setActingId(null);
    }
  };

  return (
    <ModalShell title="Discover Workspace Channels" onClose={onClose}>
      {loading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-gray-400">
          <Loader2 size={15} className="animate-spin text-blue-600" />
          Loading channels...
        </div>
      ) : channels.length === 0 ? (
        <p className="text-xs text-gray-400 text-center py-6">
          No discoverable channels found.
        </p>
      ) : (
        <div className="space-y-2.5">
          {channels.map((ch) => (
            <div
              key={ch.id}
              className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold flex items-center gap-1.5">
                  {ch.isRestricted ? (
                    <Lock size={13} className="text-amber-500" />
                  ) : (
                    <Compass size={13} className="text-blue-600" />
                  )}
                  #{ch.name}
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-500">
                    {ch.isRestricted ? "Restricted" : "Public"}
                  </span>
                </div>
                <p className="text-xs text-gray-500 truncate mt-0.5">
                  {ch.topic || `${ch.memberCount} members`}
                </p>
              </div>

              {ch.isJoined ? (
                <button
                  type="button"
                  onClick={() => {
                    onJoined(ch.id);
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-gray-700 text-xs font-semibold"
                >
                  Open
                </button>
              ) : ch.requestStatus === "PENDING" ? (
                <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 text-xs font-semibold">
                  Pending
                </span>
              ) : (
                <button
                  type="button"
                  disabled={actingId === ch.id}
                  onClick={() => void handleAction(ch)}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {actingId === ch.id && (
                    <Loader2 size={12} className="animate-spin" />
                  )}
                  {ch.isRestricted ? "Request Access" : "Join"}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </ModalShell>
  );
}

const PERMISSION_LABELS: Array<{ key: ChannelPermissionKey; label: string }> = [
  { key: "message:send", label: "Send messages" },
  { key: "call:join", label: "Join calls" },
  { key: "screen:share", label: "Share screen" },
  { key: "member:invite", label: "Invite members" },
  { key: "message:moderate", label: "Moderate / Pin" },
  { key: "channel:manage", label: "Manage channel" },
];

export function ChannelGovernanceModal({
  channelId,
  channelName,
  onClose,
}: {
  channelId: string;
  channelName: string;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"permissions" | "requests">("permissions");
  const [members, setMembers] = useState<
    Array<{
      userId: string;
      user: UserBrief;
      workspaceRole: string;
      overrides: Record<string, boolean>;
    }>
  >([]);
  const [requests, setRequests] = useState<
    Array<{
      id: string;
      createdAt: string;
      requestedBy: UserBrief;
    }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [savingUser, setSavingUser] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [permRes, reqRes] = await Promise.all([
        fetch(`/api/channels/${channelId}/permissions`),
        fetch(`/api/channels/${channelId}/requests`),
      ]);
      if (permRes.ok) {
        const d = await permRes.json();
        setMembers(d.members ?? []);
      }
      if (reqRes.ok) {
        const r = await reqRes.json();
        setRequests(r.requests ?? []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [channelId]);

  const toggleOverride = async (
    userId: string,
    key: ChannelPermissionKey,
    currentOverrides: Record<string, boolean>,
    defaultValue: boolean
  ) => {
    setSavingUser(userId);
    const nextValue = !(currentOverrides[key] ?? defaultValue);
    const updatedOverrides = { ...currentOverrides, [key]: nextValue };

    try {
      const res = await fetch(`/api/channels/${channelId}/permissions`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, overrides: updatedOverrides }),
      });
      if (res.ok) {
        setMembers((prev) =>
          prev.map((m) =>
            m.userId === userId ? { ...m, overrides: updatedOverrides } : m
          )
        );
      }
    } finally {
      setSavingUser(null);
    }
  };

  const reviewRequest = async (
    requestId: string,
    decision: "APPROVED" | "REJECTED"
  ) => {
    const res = await fetch(`/api/channels/${channelId}/requests`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId, decision }),
    });
    if (res.ok) {
      setRequests((prev) => prev.filter((r) => r.id !== requestId));
    }
  };

  return (
    <ModalShell title={`#${channelName} — Scoped Permissions & Access`} onClose={onClose}>
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-gray-100 dark:bg-gray-900">
        <button
          type="button"
          onClick={() => setTab("permissions")}
          className={`py-1.5 rounded-lg text-xs font-semibold ${
            tab === "permissions"
              ? "bg-white dark:bg-gray-800 shadow-xs"
              : "text-gray-500"
          }`}
        >
          Member Overrides
        </button>
        <button
          type="button"
          onClick={() => setTab("requests")}
          className={`py-1.5 rounded-lg text-xs font-semibold ${
            tab === "requests"
              ? "bg-white dark:bg-gray-800 shadow-xs"
              : "text-gray-500"
          }`}
        >
          Join Requests ({requests.length})
        </button>
      </div>

      {loading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-gray-400">
          <Loader2 size={15} className="animate-spin text-blue-600" />
          Loading channel governance...
        </div>
      ) : tab === "permissions" ? (
        <div className="space-y-3">
          {members.map((m) => (
            <div
              key={m.userId}
              className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 space-y-2"
            >
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold">{m.user.name}</span>
                  <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
                    {m.workspaceRole}
                  </span>
                </div>
                {savingUser === m.userId && (
                  <Loader2 size={13} className="animate-spin text-blue-600" />
                )}
              </div>

              {m.workspaceRole === "OWNER" ? (
                <p className="text-[11px] text-gray-400 flex items-center gap-1">
                  <ShieldCheck size={12} /> Workspace Owner retains all privileges
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {PERMISSION_LABELS.map((perm) => {
                    const defaultAllowed =
                      m.workspaceRole === "ADMIN" ||
                      perm.key === "message:send" ||
                      perm.key === "call:join" ||
                      (perm.key === "screen:share" && m.workspaceRole !== "GUEST");
                    const active = m.overrides[perm.key] ?? defaultAllowed;
                    return (
                      <button
                        key={perm.key}
                        type="button"
                        onClick={() =>
                          void toggleOverride(
                            m.userId,
                            perm.key,
                            m.overrides,
                            defaultAllowed
                          )
                        }
                        className={`px-2 py-1 rounded-lg text-[11px] font-medium border flex items-center justify-between transition-colors ${
                          active
                            ? "bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-300"
                            : "bg-red-50 border-red-200 text-red-700 dark:bg-red-950/30 dark:border-red-800 dark:text-red-300"
                        }`}
                      >
                        <span>{perm.label}</span>
                        <span>{active ? "Allowed" : "Denied"}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : requests.length === 0 ? (
        <p className="text-xs text-gray-400 text-center py-6">
          No pending join requests for #{channelName}.
        </p>
      ) : (
        <div className="space-y-2">
          {requests.map((r) => (
            <div
              key={r.id}
              className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 flex items-center justify-between gap-2"
            >
              <div>
                <div className="text-xs font-semibold">{r.requestedBy.name}</div>
                <div className="text-[11px] text-gray-400">
                  {r.requestedBy.email}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void reviewRequest(r.id, "APPROVED")}
                  className="p-1.5 rounded-lg bg-emerald-600 text-white"
                  title="Approve"
                >
                  <Check size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => void reviewRequest(r.id, "REJECTED")}
                  className="p-1.5 rounded-lg bg-red-600 text-white"
                  title="Decline"
                >
                  <X size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </ModalShell>
  );
}
