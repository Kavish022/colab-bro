"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BellOff,
  Check,
  Copy,
  Loader2,
  Search,
  Shield,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  Button,
  Input,
  ModalShell,
  Select,
  Textarea,
} from "@/components/ui";
import {
  ASSIGNABLE_ROLE_OPTIONS,
  WORKSPACE_JOIN_POLICY_OPTIONS,
  WORKSPACE_VISIBILITY_OPTIONS,
} from "@/components/workspace/workspace-options";
import type {
  ClusterItem,
  NotificationItem,
  RoleKey,
  WorkspaceMemberItem,
} from "@/types/workspace";

export { ModalShell };

export function CreateWorkspaceModal({
  onClose,
}: {
  onClose: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"PRIVATE" | "PUBLIC">("PRIVATE");
  const [joinPolicy, setJoinPolicy] = useState<"APPROVAL_REQUIRED" | "OPEN">(
    "APPROVAL_REQUIRED"
  );
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description,
          visibility,
          joinPolicy,
        }),
      });
      if (res.ok) {
        const { workspace } = await res.json();
        onClose();
        router.push(`/workspaces/${workspace.id}`);
        router.refresh();
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell
      title="Create New Workspace"
      subtitle="Set up channels, clusters, documents, and collaboration tools"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Workspace Name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g., Product Engineering"
        />

        <Textarea
          label="Description"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What will your team build here?"
        />

        <Select
          label="Visibility"
          value={visibility}
          onChange={setVisibility}
          options={WORKSPACE_VISIBILITY_OPTIONS}
        />

        {visibility === "PUBLIC" && (
          <Select
            label="Public Join Policy"
            value={joinPolicy}
            onChange={setJoinPolicy}
            options={WORKSPACE_JOIN_POLICY_OPTIONS}
          />
        )}

        <Button type="submit" fullWidth loading={loading}>
          {loading ? "Creating..." : "Create Workspace"}
        </Button>
      </form>
    </ModalShell>
  );
}

export function MembersPermissionsModal({
  workspaceId,
  members,
  clusters,
  myRole,
  currentUserId,
  onClose,
  onUpdated,
}: {
  workspaceId: string;
  members: WorkspaceMemberItem[];
  clusters: ClusterItem[];
  myRole: RoleKey;
  currentUserId: string;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Exclude<RoleKey, "OWNER">>("MEMBER");
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [joinRequests, setJoinRequests] = useState<
    Array<{
      id: string;
      message: string;
      requester: { id: string; name: string; email?: string };
    }>
  >([]);

  const canManage = myRole === "OWNER" || myRole === "ADMIN";
  const canInvite = canManage || myRole === "MODERATOR";

  useEffect(() => {
    if (!canInvite) return;
    void fetch(`/api/workspaces/${workspaceId}/requests`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.requests) setJoinRequests(data.requests);
      });
  }, [workspaceId, canInvite]);

  const handleReviewRequest = async (
    requestId: string,
    decision: "APPROVED" | "REJECTED"
  ) => {
    const res = await fetch(`/api/workspaces/${workspaceId}/requests`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId, decision }),
    });
    if (res.ok) {
      setJoinRequests((prev) => prev.filter((r) => r.id !== requestId));
      onUpdated();
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch(`/api/workspaces/${workspaceId}/invitations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim() || undefined, role, maxUses: 5 }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback(data.error ?? "Invite failed");
      return;
    }
    if (data.mode === "direct") {
      setFeedback(`Added ${data.membership.user.email} directly as ${role}`);
      setEmail("");
      onUpdated();
    } else if (data.invitation) {
      setInviteUrl(`${window.location.origin}/invite/${data.invitation.token}`);
      setFeedback("Invitation link generated!");
      setEmail("");
    }
  };

  const handleRoleChange = async (
    userId: string,
    newRole: Exclude<RoleKey, "OWNER">
  ) => {
    await fetch(`/api/workspaces/${workspaceId}/members`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, role: newRole }),
    });
    onUpdated();
  };

  const handleRemove = async (userId: string) => {
    await fetch(`/api/workspaces/${workspaceId}/members`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    onUpdated();
  };

  return (
    <ModalShell title="Workspace Members & RBAC Permissions" onClose={onClose}>
      {canInvite && (
        <form
          onSubmit={handleInvite}
          className="space-y-3 p-3.5 rounded-xl bg-gray-50/90 dark:bg-gray-900/80 border border-gray-200 dark:border-gray-700"
        >
          <div className="text-xs font-semibold flex items-center gap-1.5 text-gray-800 dark:text-gray-200">
            <UserPlus size={14} className="text-blue-600" />
            Invite by Email or Generate Link
          </div>
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <Input
                inputSize="xs"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Optional email (empty for shareable link)"
              />
            </div>
            <div className="w-36 shrink-0">
              <Select
                size="xs"
                align="right"
                minMenuWidth={240}
                value={role}
                onChange={setRole}
                options={ASSIGNABLE_ROLE_OPTIONS}
              />
            </div>
          </div>
          <Button type="submit" size="xs" fullWidth>
            Add Member / Create Invite Link
          </Button>
          {feedback && (
            <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {feedback}
            </p>
          )}
          {inviteUrl && (
            <div className="flex items-center gap-2 p-2 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs">
              <span className="truncate flex-1">{inviteUrl}</span>
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(inviteUrl)}
                className="text-blue-600 dark:text-blue-400 font-semibold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Copy size={12} /> Copy
              </button>
            </div>
          )}
        </form>
      )}

      {canInvite && joinRequests.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 space-y-2">
          <div className="text-xs font-bold text-amber-800 dark:text-amber-300">
            Pending Join Requests ({joinRequests.length})
          </div>
          {joinRequests.map((req) => (
            <div
              key={req.id}
              className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-gray-900 p-2 rounded-lg border border-amber-100 dark:border-gray-700"
            >
              <div className="min-w-0">
                <div className="font-semibold truncate">{req.requester.name}</div>
                <div className="text-[11px] text-gray-400 truncate">
                  {req.message || req.requester.email}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleReviewRequest(req.id, "APPROVED")}
                  className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                  title="Approve"
                >
                  <Check size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => void handleReviewRequest(req.id, "REJECTED")}
                  className="p-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                  title="Decline"
                >
                  <X size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
          Members ({members.length})
        </div>
        {members.map((m) => (
          <div
            key={m.id}
            className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-gray-200 dark:border-gray-700"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-gray-900 dark:text-white truncate">
                {m.user.name} {m.userId === currentUserId ? "(You)" : ""}
              </div>
              <div className="text-[11px] text-gray-400 truncate">
                {m.user.email}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {canManage && m.role.key !== "OWNER" ? (
                <>
                  <div className="w-32">
                    <Select
                      size="xs"
                      align="right"
                      minMenuWidth={230}
                      value={m.role.key as Exclude<RoleKey, "OWNER">}
                      onChange={(newRole) =>
                        void handleRoleChange(m.userId, newRole)
                      }
                      options={ASSIGNABLE_ROLE_OPTIONS}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRemove(m.userId)}
                    title="Remove & revoke access"
                    className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg cursor-pointer transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                </>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-[11px] font-semibold">
                  <Shield size={11} /> {m.role.key}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {clusters.length > 0 && canManage && (
        <div className="text-[11px] text-gray-400">
          Private cluster membership is managed per cluster in the left sidebar.
        </div>
      )}
    </ModalShell>
  );
}

export function SearchModal({
  workspaceId,
  onClose,
}: {
  workspaceId: string;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<{
    messages: Array<{ id: string; text: string; channel?: { name: string } }>;
    documents: Array<{ id: string; title: string }>;
    tasks: Array<{ id: string; title: string; status: string }>;
    snippets: Array<{ id: string; title: string; language: string }>;
  } | null>(null);

  const runSearch = async (q: string) => {
    setQuery(q);
    if (!q.trim()) {
      setResults(null);
      return;
    }
    setSearching(true);
    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/search?q=${encodeURIComponent(q)}`
      );
      if (res.ok) setResults(await res.json());
    } finally {
      setSearching(false);
    }
  };

  return (
    <ModalShell title="Workspace-Wide Search" onClose={onClose}>
      <Input
        autoFocus
        value={query}
        onChange={(e) => void runSearch(e.target.value)}
        placeholder="Search messages, documents, tasks, snippets..."
        leftIcon={
          searching ? (
            <Loader2 size={16} className="animate-spin text-blue-600" />
          ) : (
            <Search size={16} />
          )
        }
      />

      {results && (
        <div className="space-y-3 text-xs">
          <div>
            <div className="font-bold text-gray-500 mb-1">
              Messages ({results.messages.length})
            </div>
            {results.messages.map((m) => (
              <div key={m.id} className="p-2 rounded bg-gray-50 dark:bg-gray-900 mb-1">
                <span className="text-blue-600 font-semibold mr-1">
                  #{m.channel?.name ?? "chat"}
                </span>
                {m.text}
              </div>
            ))}
          </div>
          <div>
            <div className="font-bold text-gray-500 mb-1">
              Documents ({results.documents.length})
            </div>
            {results.documents.map((d) => (
              <div key={d.id} className="p-2 rounded bg-gray-50 dark:bg-gray-900 mb-1">
                📄 {d.title}
              </div>
            ))}
          </div>
          <div>
            <div className="font-bold text-gray-500 mb-1">
              Tasks ({results.tasks.length})
            </div>
            {results.tasks.map((t) => (
              <div key={t.id} className="p-2 rounded bg-gray-50 dark:bg-gray-900 mb-1">
                ✅ {t.title} ({t.status})
              </div>
            ))}
          </div>
          <div>
            <div className="font-bold text-gray-500 mb-1">
              Code Snippets ({results.snippets.length})
            </div>
            {results.snippets.map((s) => (
              <div key={s.id} className="p-2 rounded bg-gray-50 dark:bg-gray-900 mb-1">
                💻 {s.title} ({s.language})
              </div>
            ))}
          </div>
        </div>
      )}
    </ModalShell>
  );
}

export function NotificationsModal({
  workspaceId,
  notifications,
  onClose,
  onMarkedRead,
}: {
  workspaceId: string;
  notifications: NotificationItem[];
  onClose: () => void;
  onMarkedRead: () => void;
}) {
  const [muted, setMuted] = useState(false);

  const handleMarkAll = async () => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    onMarkedRead();
  };

  const handleToggleMute = async () => {
    const next = !muted;
    setMuted(next);
    await fetch("/api/notifications", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId, muted: next }),
    });
  };

  return (
    <ModalShell title="Notifications & Preferences" onClose={onClose}>
      <div className="flex items-center justify-between">
        <Button
          type="button"
          size="xs"
          variant={muted ? "warningOutline" : "outline"}
          leftIcon={<BellOff size={13} />}
          onClick={() => void handleToggleMute()}
        >
          {muted ? "Workspace Muted" : "Mute Workspace"}
        </Button>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          onClick={() => void handleMarkAll()}
          className="text-blue-600 dark:text-blue-400"
        >
          Mark all read
        </Button>
      </div>

      {notifications.length === 0 ? (
        <p className="text-xs text-gray-400 text-center py-6">
          You are all caught up!
        </p>
      ) : (
        <div className="space-y-2">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`p-3 rounded-xl border text-xs ${
                n.readAt
                  ? "border-gray-200 dark:border-gray-700 opacity-75"
                  : "border-blue-300 bg-blue-50/50 dark:bg-blue-950/30"
              }`}
            >
              <div className="font-semibold text-gray-900 dark:text-white">
                {n.title}
              </div>
              {n.body && (
                <p className="text-gray-600 dark:text-gray-300 mt-0.5">{n.body}</p>
              )}
              <div className="text-[10px] text-gray-400 mt-1">
                {n.type} • {new Date(n.createdAt).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      )}
    </ModalShell>
  );
}
