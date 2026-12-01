"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  Check,
  Copy,
  Globe,
  Hash,
  Layers,
  Lock,
  ShieldAlert,
  Trash2,
  UserCheck,
} from "lucide-react";
import {
  Button,
  Input,
  ModalShell,
  Select,
  SwitchField,
  Textarea,
  type SelectOption,
} from "@/components/ui";
import {
  WORKSPACE_JOIN_POLICY_OPTIONS,
  WORKSPACE_VISIBILITY_OPTIONS,
} from "@/components/workspace/workspace-options";
import type {
  ClusterItem,
  RoleKey,
  WorkspaceMemberItem,
  WorkspaceSummary,
} from "@/types/workspace";

export function WorkspaceSettingsModal({
  workspace,
  members,
  myRole,
  currentUserId,
  onClose,
  onUpdated,
}: {
  workspace: {
    id: string;
    name: string;
    description: string;
    visibility: "PUBLIC" | "PRIVATE";
    joinPolicy?: "APPROVAL_REQUIRED" | "OPEN";
    slug: string;
  };
  members: WorkspaceMemberItem[];
  myRole: RoleKey;
  currentUserId: string;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(workspace.name);
  const [description, setDescription] = useState(workspace.description);
  const [visibility, setVisibility] = useState<"PUBLIC" | "PRIVATE">(
    workspace.visibility
  );
  const [joinPolicy, setJoinPolicy] = useState<"APPROVAL_REQUIRED" | "OPEN">(
    workspace.joinPolicy ?? "APPROVAL_REQUIRED"
  );
  const [newOwnerId, setNewOwnerId] = useState("");
  const [saving, setSaving] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [copiedSlug, setCopiedSlug] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isOwner = myRole === "OWNER";

  const transferOptions = useMemo<SelectOption<string>[]>(
    () =>
      members
        .filter((m) => m.userId !== currentUserId)
        .map((m) => ({
          value: m.userId,
          label: m.user.name,
          description: m.user.email,
          badge: m.role.key,
          icon: (
            <span
              className="w-5 h-5 rounded-full text-white text-[9px] font-bold inline-flex items-center justify-center shrink-0"
              style={{ backgroundColor: m.user.color || "#3b82f6" }}
            >
              {m.user.name.slice(0, 2).toUpperCase()}
            </span>
          ),
        })),
    [members, currentUserId]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/workspaces/${workspace.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description,
          visibility,
          joinPolicy,
        }),
      });
      if (res.ok) {
        setFeedback("Workspace settings saved.");
        onUpdated();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleTransfer = async () => {
    if (!newOwnerId) return;
    setTransferring(true);
    try {
      const res = await fetch(`/api/workspaces/${workspace.id}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newOwnerId }),
      });
      if (res.ok) {
        onUpdated();
        onClose();
      }
    } finally {
      setTransferring(false);
    }
  };

  const handleArchive = async () => {
    await fetch(`/api/workspaces/${workspace.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isArchived: true }),
    });
    router.push("/");
    router.refresh();
  };

  const handleDelete = async () => {
    if (!window.confirm("Permanently delete this workspace and all its data?"))
      return;
    const res = await fetch(`/api/workspaces/${workspace.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      router.push("/");
      router.refresh();
    }
  };

  const copySlug = () => {
    void navigator.clipboard.writeText(workspace.slug);
    setCopiedSlug(true);
    setTimeout(() => setCopiedSlug(false), 1800);
  };

  return (
    <ModalShell
      title="Workspace Settings"
      subtitle="Configure general info, visibility, and ownership"
      onClose={onClose}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-900/80 border border-gray-200 dark:border-gray-700 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-gray-500 dark:text-gray-400 shrink-0 font-medium">
            Workspace ID
          </span>
          <code className="text-blue-600 dark:text-blue-400 font-mono truncate">
            {workspace.slug}
          </code>
        </div>
        <button
          type="button"
          onClick={copySlug}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer shrink-0"
        >
          {copiedSlug ? (
            <>
              <Check size={12} className="text-emerald-600" /> Copied
            </>
          ) : (
            <>
              <Copy size={12} /> Copy ID
            </>
          )}
        </button>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        <Input
          label="Workspace Name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Workspace name"
        />

        <Textarea
          label="Description"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What is this workspace about?"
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

        {feedback && (
          <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <Check size={14} /> {feedback}
          </div>
        )}

        <Button type="submit" fullWidth loading={saving}>
          Save Changes
        </Button>
      </form>

      {isOwner && (
        <div className="pt-4 border-t border-gray-200 dark:border-gray-700 space-y-3">
          <div className="text-xs font-bold text-red-600 dark:text-red-400 flex items-center gap-1.5">
            <ShieldAlert size={14} /> Ownership & Danger Zone
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1 min-w-0">
              <Select
                label="Transfer Ownership"
                size="sm"
                searchable={transferOptions.length > 5}
                value={newOwnerId}
                onChange={setNewOwnerId}
                placeholder="Select member to transfer ownership..."
                emptyText="No other members in this workspace yet"
                options={transferOptions}
              />
            </div>
            <Button
              type="button"
              variant="warning"
              size="sm"
              loading={transferring}
              disabled={!newOwnerId}
              onClick={() => void handleTransfer()}
              className="shrink-0 h-[36px]"
            >
              Transfer
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <Button
              type="button"
              variant="warningOutline"
              size="sm"
              leftIcon={<Archive size={13} />}
              onClick={() => void handleArchive()}
            >
              Archive Workspace
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              leftIcon={<Trash2 size={13} />}
              onClick={() => void handleDelete()}
            >
              Delete Forever
            </Button>
          </div>
        </div>
      )}
    </ModalShell>
  );
}

export function CreateClusterModal({
  workspaceId,
  onClose,
  onCreated,
}: {
  workspaceId: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/clusters`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), description, isPrivate }),
      });
      if (res.ok) {
        onCreated();
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      title="Create Cluster"
      subtitle="Organize projects, teams, or departments inside this workspace"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Cluster Name"
          required
          leftIcon={<Layers size={15} />}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g., Backend Engineering"
        />
        <Textarea
          label="Purpose"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What does this cluster focus on?"
        />
        <SwitchField
          checked={isPrivate}
          onChange={setIsPrivate}
          icon={isPrivate ? <Lock size={15} /> : <Globe size={15} />}
          label="Private Cluster"
          description="Only assigned cluster members and admins can view channels & files here."
        />
        <Button type="submit" fullWidth loading={submitting}>
          Create Cluster
        </Button>
      </form>
    </ModalShell>
  );
}

export function ClusterAccessModal({
  cluster,
  workspaceMembers,
  onClose,
  onUpdated,
}: {
  cluster: ClusterItem;
  workspaceMembers: WorkspaceMemberItem[];
  onClose: () => void;
  onUpdated: () => void;
}) {
  const memberIds = new Set(cluster.members.map((m) => m.userId));

  const toggleMember = async (userId: string, isMember: boolean) => {
    await fetch(`/api/clusters/${cluster.id}/members`, {
      method: isMember ? "DELETE" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, role: "MEMBER" }),
    });
    onUpdated();
  };

  return (
    <ModalShell title={`Cluster Members — ${cluster.name}`} onClose={onClose}>
      <div className="space-y-2">
        {workspaceMembers.map((m) => {
          const inCluster = memberIds.has(m.userId);
          return (
            <div
              key={m.userId}
              className="flex items-center justify-between p-2.5 rounded-xl border border-gray-200 dark:border-gray-700 text-xs"
            >
              <div>
                <div className="font-semibold text-gray-900 dark:text-white">
                  {m.user.name}
                </div>
                <div className="text-gray-400">{m.user.email}</div>
              </div>
              <Button
                type="button"
                size="xs"
                variant={inCluster ? "dangerOutline" : "primary"}
                onClick={() => void toggleMember(m.userId, inCluster)}
              >
                {inCluster ? "Remove" : "Grant Access"}
              </Button>
            </div>
          );
        })}
      </div>
    </ModalShell>
  );
}

export function CreateChannelModal({
  workspaceId,
  clusters,
  onClose,
  onCreated,
}: {
  workspaceId: string;
  clusters: ClusterItem[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [type, setType] = useState<"PUBLIC" | "PRIVATE">("PUBLIC");
  const [isRestricted, setIsRestricted] = useState(false);
  const [clusterId, setClusterId] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const clusterOptions = useMemo<SelectOption<string>[]>(
    () => [
      {
        value: "",
        label: "Workspace-wide Channel",
        description: "Available across the entire workspace",
        icon: <Globe size={14} />,
      },
      ...clusters.map((c) => ({
        value: c.id,
        label: c.name,
        description: c.isPrivate ? "Private cluster" : "Public cluster",
        icon: <Layers size={14} />,
      })),
    ],
    [clusters]
  );

  const channelTypeOptions: SelectOption<"PUBLIC" | "PRIVATE">[] = [
    {
      value: "PUBLIC",
      label: "Public Channel",
      description: "Visible to workspace members",
      icon: <Hash size={14} />,
    },
    {
      value: "PRIVATE",
      label: "Private Channel",
      description: "Hidden from non-admins and uninvited members",
      icon: <Lock size={14} />,
    },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/channels`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          topic,
          type,
          isRestricted,
          clusterId: clusterId || undefined,
        }),
      });
      if (res.ok) {
        onCreated();
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      title="Create Channel"
      subtitle="Add a dedicated conversation stream"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Channel Name"
          required
          leftIcon={<Hash size={15} />}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="sprint-planning"
        />
        <Input
          label="Topic"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Optional discussion topic"
        />
        <Select
          label="Cluster Scope"
          value={clusterId}
          onChange={setClusterId}
          options={clusterOptions}
        />
        <Select
          label="Channel Privacy"
          value={type}
          onChange={setType}
          options={channelTypeOptions}
        />
        <SwitchField
          checked={isRestricted}
          onChange={setIsRestricted}
          icon={<UserCheck size={15} />}
          label="Restricted Channel"
          description="Members must request access from a channel moderator or admin."
        />
        <Button type="submit" fullWidth loading={submitting}>
          Create Channel
        </Button>
      </form>
    </ModalShell>
  );
}

export function DiscoverWorkspacesModal({
  publicWorkspaces,
  onClose,
}: {
  publicWorkspaces: Array<
    Pick<WorkspaceSummary, "id" | "name" | "description" | "slug"> & {
      joinPolicy?: "APPROVAL_REQUIRED" | "OPEN";
      requestStatus?: "PENDING" | "APPROVED" | "REJECTED" | null;
    }
  >;
  onClose: () => void;
}) {
  const router = useRouter();
  const [requestedIds, setRequestedIds] = useState<Set<string>>(new Set());

  const handleJoin = async (id: string) => {
    const res = await fetch(`/api/workspaces/${id}/requests`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.joined) {
        onClose();
        router.push(`/workspaces/${id}`);
        router.refresh();
      } else {
        setRequestedIds((prev) => new Set(prev).add(id));
      }
    }
  };

  return (
    <ModalShell title="Discover Public Workspaces" onClose={onClose}>
      {publicWorkspaces.length === 0 ? (
        <p className="text-xs text-gray-400 text-center py-4">
          No additional public workspaces available right now.
        </p>
      ) : (
        <div className="space-y-2">
          {publicWorkspaces.map((ws) => {
            const isPending =
              ws.requestStatus === "PENDING" || requestedIds.has(ws.id);
            return (
              <div
                key={ws.id}
                className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="text-sm font-semibold text-gray-900 dark:text-white">
                    {ws.name}
                  </div>
                  <div className="text-xs text-gray-500">{ws.description}</div>
                </div>
                {isPending ? (
                  <span className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 text-xs font-semibold shrink-0">
                    Pending
                  </span>
                ) : (
                  <Button
                    type="button"
                    size="xs"
                    onClick={() => void handleJoin(ws.id)}
                    className="shrink-0"
                  >
                    {ws.joinPolicy === "OPEN" ? "Join" : "Request Join"}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </ModalShell>
  );
}
