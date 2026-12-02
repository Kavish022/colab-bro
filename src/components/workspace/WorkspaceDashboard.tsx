"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  CheckSquare,
  ChevronDown,
  Code2,
  Compass,
  FileText,
  FolderUp,
  Hash,
  Layers,
  LayoutGrid,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Moon,
  PenTool,
  PhoneCall,
  Pin,
  Plus,
  Search,
  Settings,
  Sun,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { WORKSPACE_COOKIE } from "@/lib/auth/navigation";
import { getColabSocket } from "@/lib/socket/client";
import { useLogoLoader } from "@/context/LogoLoaderContext";
import { useCall } from "@/context/CallContext";
import ChannelChat from "@/components/workspace/ChannelChat";
import WhiteboardPanel from "@/components/workspace/WhiteboardPanel";
import {
  FilesPanel,
  SnippetsPanel,
  TasksPanel,
  WorkspaceDocsPanel,
} from "@/components/workspace/ToolkitPanels";
import { DiscoverChannelsModal } from "@/components/workspace/ChannelModals";
import {
  CreateWorkspaceModal,
  MembersPermissionsModal,
  NotificationsModal,
  SearchModal,
} from "@/components/workspace/Modals";
import {
  ClusterAccessModal,
  CreateChannelModal,
  CreateClusterModal,
  DiscoverWorkspacesModal,
  WorkspaceSettingsModal,
} from "@/components/workspace/SettingsModals";
import type {
  AuditLogItem,
  ChannelItem,
  ClusterItem,
  DocumentItem,
  MessageAttachmentItem,
  NotificationItem,
  OnlinePresenceItem,
  RoleKey,
  SnippetItem,
  TaskItem,
  UserBrief,
  WhiteboardItem,
  WorkspaceMemberItem,
  WorkspaceSummary,
} from "@/types/workspace";
import type { Socket } from "socket.io-client";

type CenterView = "chat" | "docs" | "tasks" | "snippets" | "whiteboards" | "files";
type RightTab = "members" | "pinned" | "activity";

interface WorkspaceDashboardProps {
  initialChannelId: string;
  currentUser: UserBrief;
  myWorkspaces: WorkspaceSummary[];
  publicWorkspaces: Array<Pick<WorkspaceSummary, "id" | "name" | "description" | "slug">>;
  initialSnapshot: {
    workspace: {
      id: string;
      slug: string;
      name: string;
      description: string;
      visibility: "PUBLIC" | "PRIVATE";
      ownerId: string;
    };
    myRole: RoleKey;
    myPermissions: string[];
    members: WorkspaceMemberItem[];
    clusters: ClusterItem[];
    channels: ChannelItem[];
    presence: OnlinePresenceItem[];
    auditLogs: AuditLogItem[];
  };
  initialResources: {
    documents: DocumentItem[];
    tasks: TaskItem[];
    snippets: SnippetItem[];
    whiteboards: WhiteboardItem[];
    attachments: Array<MessageAttachmentItem & { createdAt: string; uploader: UserBrief }>;
    pinnedMessages: Array<{
      id: string;
      text: string;
      user: UserBrief;
      channel: { id: string; name: string } | null;
    }>;
  };
  initialNotifications: {
    notifications: NotificationItem[];
    unreadCount: number;
  };
}

export default function WorkspaceDashboard({
  initialChannelId,
  currentUser,
  myWorkspaces,
  publicWorkspaces,
  initialSnapshot,
  initialResources,
  initialNotifications,
}: WorkspaceDashboardProps) {
  const router = useRouter();
  const { renderLogo, showLoader } = useLogoLoader();
  const {
    isConnected: callConnected,
    isConnecting: callConnecting,
    channelId: activeCallChannelId,
    startCall,
    setLayoutMode: setCallLayoutMode,
  } = useCall();
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [resources, setResources] = useState(initialResources);
  const [presence, setPresence] = useState<OnlinePresenceItem[]>(
    initialSnapshot.presence
  );
  const [notifications, setNotifications] = useState(
    initialNotifications.notifications
  );
  const [unreadCount, setUnreadCount] = useState(
    initialNotifications.unreadCount
  );

  const [centerView, setCenterView] = useState<CenterView>("chat");
  const [rightTab, setRightTab] = useState<RightTab>("members");
  const [activeChannelId, setActiveChannelId] = useState<string>(
    initialChannelId
  );
  const [darkMode, setDarkMode] = useState(false);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [leftWidth, setLeftWidth] = useState(260);
  const [rightWidth, setRightWidth] = useState(296);
  const [openingDmId, setOpeningDmId] = useState<string | null>(null);

  // Modals
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [createWsOpen, setCreateWsOpen] = useState(false);
  const [discoverOpen, setDiscoverOpen] = useState(false);
  const [discoverChannelsOpen, setDiscoverChannelsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [createClusterOpen, setCreateClusterOpen] = useState(false);
  const [clusterManage, setClusterManage] = useState<ClusterItem | null>(null);
  const [createChannelOpen, setCreateChannelOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const workspaceId = snapshot.workspace.id;
  useEffect(() => {
    const channelId = snapshot.channels.find((channel) => channel.id === activeChannelId)?.id;
    const value = encodeURIComponent(JSON.stringify({ userId: currentUser.id, workspaceId, channelId }));
    document.cookie = `${WORKSPACE_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  }, [currentUser.id, workspaceId, activeChannelId, snapshot.channels]);
  const canManage =
    snapshot.myRole === "OWNER" || snapshot.myRole === "ADMIN";
  const canEdit = snapshot.myRole !== "GUEST";
  const canEditTasks = snapshot.myRole === "OWNER" || snapshot.myPermissions.includes("resource:write");

  const refreshWorkspace = useCallback(async () => {
    const [snapRes, resRes] = await Promise.all([
      fetch(`/api/workspaces/${workspaceId}`),
      fetch(`/api/workspaces/${workspaceId}/resources`),
    ]);
    if (snapRes.status === 403 || snapRes.status === 404) {
      router.push("/");
      return;
    }
    if (snapRes.ok) {
      const nextSnap = await snapRes.json();
      setSnapshot(nextSnap);
      if (
        nextSnap.channels?.length > 0 &&
        !nextSnap.channels.some((c: ChannelItem) => c.id === activeChannelId)
      ) {
        setActiveChannelId(nextSnap.channels[0].id);
      }
    }
    if (resRes.ok) {
      setResources(await resRes.json());
    }
  }, [workspaceId, activeChannelId, router]);

  const refreshNotifications = useCallback(async () => {
    const res = await fetch(`/api/notifications?workspaceId=${workspaceId}`);
    if (res.ok) {
      const data = await res.json();
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    }
  }, [workspaceId]);

  useEffect(() => {
    const html = window.document.documentElement;
    if (darkMode) html.classList.add("dark");
    else html.classList.remove("dark");
  }, [darkMode]);

  // Persistent Socket.IO connection & real-time workspace synchronization
  useEffect(() => {
    const sock = getColabSocket();
    setSocket(sock);

    const joinWs = () => {
      setConnected(true);
      sock.emit(
        "workspace:join",
        { workspaceId },
        (res: { ok: boolean; presence?: OnlinePresenceItem[] }) => {
          if (res?.ok && res.presence) {
            setPresence(res.presence);
          }
        }
      );
    };

    if (sock.connected) joinWs();

    const onDisconnect = () => setConnected(false);
    const onPresence = (payload: {
      workspaceId: string;
      presence: OnlinePresenceItem[];
    }) => {
      if (payload.workspaceId === workspaceId) {
        setPresence(payload.presence);
      }
    };
    const onWorkspaceSync = () => void refreshWorkspace();
    const onNotification = (item: NotificationItem) => {
      setNotifications((prev) => [item, ...prev]);
      setUnreadCount((c) => c + 1);
    };
    const onRevoked = (payload: { workspaceId: string }) => {
      if (payload.workspaceId === workspaceId) {
        router.push("/");
      }
    };

    sock.on("connect", joinWs);
    sock.on("disconnect", onDisconnect);
    sock.on("presence:update", onPresence);
    sock.on("workspace:updated", onWorkspaceSync);
    sock.on("cluster:updated", onWorkspaceSync);
    sock.on("channel:updated", onWorkspaceSync);
    sock.on("member:updated", onWorkspaceSync);
    sock.on("toolkit:updated", onWorkspaceSync);
    sock.on("notification:new", onNotification);
    sock.on("access:revoked", onRevoked);

    // Periodic heartbeat for multi-tab TTL presence
    const hb = setInterval(() => {
      if (sock.connected) {
        sock.emit("presence:heartbeat", { workspaceId, status: "online" });
      }
    }, 25_000);

    return () => {
      clearInterval(hb);
      sock.emit("workspace:leave", { workspaceId });
      sock.off("connect", joinWs);
      sock.off("disconnect", onDisconnect);
      sock.off("presence:update", onPresence);
      sock.off("workspace:updated", onWorkspaceSync);
      sock.off("cluster:updated", onWorkspaceSync);
      sock.off("channel:updated", onWorkspaceSync);
      sock.off("member:updated", onWorkspaceSync);
      sock.off("toolkit:updated", onWorkspaceSync);
      sock.off("notification:new", onNotification);
      sock.off("access:revoked", onRevoked);
    };
  }, [workspaceId, refreshWorkspace, router]);

  const handleOpenDirectMessage = async (targetUserId: string) => {
    if (targetUserId === currentUser.id) return;
    setOpeningDmId(targetUserId);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/channels`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "direct", targetUserId }),
      });
      if (res.ok) {
        const { channel } = await res.json();
        await refreshWorkspace();
        setActiveChannelId(channel.id);
        setCenterView("chat");
      }
    } finally {
      setOpeningDmId(null);
    }
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  const activeChannel =
    snapshot.channels.find((c) => c.id === activeChannelId) ??
    snapshot.channels[0];
  const presenceByUser = new Map(presence.map((p) => [p.userId, p]));
  const totalConnections = presence.reduce(
    (sum, p) => sum + (p.connectionCount ?? 1),
    0
  );
  const publicChannels = snapshot.channels.filter((c) => c.type !== "DIRECT");
  const dmChannels = snapshot.channels.filter((c) => c.type === "DIRECT");

  return (
    <div className="h-screen w-full flex flex-col bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 overflow-hidden">
      {/* Top Workspace Header */}
      <header className="h-14 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5 relative">
          <Link
            href="/dashboard"
            onClick={() => showLoader("Returning to dashboard...")}
            title="All Workspaces Dashboard"
            className="flex items-center gap-2 pr-2 rounded-xl hover:opacity-90 transition-opacity"
          >
            {renderLogo({ size: 32 })}
            <LayoutGrid size={15} className="text-gray-500 dark:text-gray-400" />
          </Link>

          <button
            type="button"
            onClick={() => setSwitcherOpen((o) => !o)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-900 hover:bg-gray-200 dark:hover:bg-gray-700 text-sm font-bold transition-colors"
          >
            <span>{snapshot.workspace.name}</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300">
              {snapshot.myRole}
            </span>
            <ChevronDown size={14} />
          </button>

          {switcherOpen && (
            <div className="absolute top-11 left-10 z-40 w-72 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-xl p-2 space-y-1 animate-scale-in">
              <div className="px-2 py-1 text-[10px] font-bold uppercase text-gray-400">
                Your Workspaces
              </div>
              {myWorkspaces.map((ws) => (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    if (ws.id !== workspaceId) {
                      showLoader(`Switching to ${ws.name}...`);
                      router.push(`/workspaces/${ws.id}`);
                    }
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between ${
                    ws.id === workspaceId
                      ? "bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-semibold"
                      : "hover:bg-gray-100 dark:hover:bg-gray-700"
                  }`}
                >
                  <span className="truncate">{ws.name}</span>
                  <span className="text-[10px] text-gray-400">{ws.role}</span>
                </button>
              ))}
              <div className="border-t border-gray-200 dark:border-gray-700 pt-1 mt-1 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    setCreateWsOpen(true);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-blue-600 font-semibold flex items-center gap-1.5 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                >
                  <Plus size={14} /> Create Workspace
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    setDiscoverOpen(true);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-gray-600 dark:text-gray-300 flex items-center gap-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <Compass size={14} /> Discover Public Workspaces
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 text-xs text-gray-500 hover:border-blue-400"
          >
            <Search size={13} />
            Search workspace...
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span
            title={connected ? "Real-time Socket Connected" : "Reconnecting..."}
            className={`inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg ${
              connected
                ? "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                : "text-amber-600 bg-amber-50 dark:bg-amber-950/40 animate-pulse"
            }`}
          >
            {connected ? <Wifi size={12} /> : <WifiOff size={12} />}
            {connected ? "Live" : "Reconnecting"}
          </span>

          {activeChannel && (
            <button
              type="button"
              disabled={callConnecting}
              onClick={() => {
                if (callConnected && activeCallChannelId === activeChannel.id) {
                  setCallLayoutMode("floating");
                } else {
                  void startCall({
                    workspaceId,
                    channelId: activeChannel.id,
                    channelName: activeChannel.name,
                    withVideo: true,
                  });
                }
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
            >
              {callConnecting ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <PhoneCall size={13} />
              )}
              {callConnected ? "Active Huddle" : "Huddle"}
            </button>
          )}

          <button
            type="button"
            onClick={() => setMembersOpen(true)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-medium hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            <Users size={14} />
            Members ({snapshot.members.length})
          </button>

          <button
            type="button"
            onClick={() => setNotificationsOpen(true)}
            className="relative p-2 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700"
            title="Notifications"
          >
            <Bell size={16} />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </button>

          {canManage && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="p-2 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700"
              title="Workspace Settings"
            >
              <Settings size={16} />
            </button>
          )}

          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="p-2 rounded-lg bg-gray-100 dark:bg-gray-700"
            title="Toggle theme"
          >
            {darkMode ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="p-2 rounded-lg bg-gray-100 dark:bg-gray-700 hover:text-red-500"
            title="Sign out"
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {/* Main 3-Panel Body */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Navigation Sidebar */}
        <aside
          style={{ width: leftWidth }}
          className="shrink-0 border-r border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex flex-col overflow-y-auto"
        >
          {/* Toolkit Switcher */}
          <div className="p-3 border-b border-gray-200 dark:border-gray-700 space-y-1">
            <div className="text-[10px] font-bold uppercase text-gray-400 px-2 mb-1">
              Collaboration Toolkit
            </div>
            {(
              [
                { id: "chat", label: "Conversations", icon: MessageSquare },
                { id: "docs", label: "Shared Docs", icon: FileText },
                { id: "tasks", label: "Tasks Board", icon: CheckSquare },
                { id: "snippets", label: "Code Snippets", icon: Code2 },
                { id: "whiteboards", label: "Whiteboards", icon: PenTool },
                { id: "files", label: "Files & Media", icon: FolderUp },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCenterView(item.id)}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    centerView === item.id
                      ? "bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 font-semibold"
                      : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                  }`}
                >
                  <Icon size={14} />
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Clusters */}
          <div className="p-3 border-b border-gray-200 dark:border-gray-700 space-y-1">
            <div className="flex items-center justify-between px-2 mb-1">
              <span className="text-[10px] font-bold uppercase text-gray-400">
                Clusters ({snapshot.clusters.length})
              </span>
              {canManage && (
                <button
                  type="button"
                  onClick={() => setCreateClusterOpen(true)}
                  className="text-gray-400 hover:text-blue-600"
                  title="New cluster"
                >
                  <Plus size={14} />
                </button>
              )}
            </div>
            {snapshot.clusters.map((cluster) => (
              <div
                key={cluster.id}
                className="flex items-center justify-between px-2 py-1 rounded-lg text-xs hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                <span className="flex items-center gap-1.5 truncate">
                  {cluster.isPrivate ? (
                    <Lock size={12} className="text-amber-500 shrink-0" />
                  ) : (
                    <Layers size={12} className="text-blue-500 shrink-0" />
                  )}
                  <span className="truncate">{cluster.name}</span>
                </span>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => setClusterManage(cluster)}
                    className="text-[10px] text-blue-600 hover:underline"
                  >
                    Access
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Channels */}
          <div className="p-3 border-b border-gray-200 dark:border-gray-700 space-y-1">
            <div className="flex items-center justify-between px-2 mb-1">
              <span className="text-[10px] font-bold uppercase text-gray-400">
                Channels
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDiscoverChannelsOpen(true)}
                  className="text-gray-400 hover:text-blue-600"
                  title="Discover channels"
                >
                  <Compass size={13} />
                </button>
                {(canManage || snapshot.myRole === "MODERATOR") && (
                  <button
                    type="button"
                    onClick={() => setCreateChannelOpen(true)}
                    className="text-gray-400 hover:text-blue-600"
                    title="New channel"
                  >
                    <Plus size={14} />
                  </button>
                )}
              </div>
            </div>
            {publicChannels.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setActiveChannelId(ch.id);
                  setCenterView("chat");
                }}
                className={`w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs ${
                  activeChannelId === ch.id && centerView === "chat"
                    ? "bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 font-semibold"
                    : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                }`}
              >
                {ch.type === "PRIVATE" ? <Lock size={12} /> : <Hash size={13} />}
                <span className="truncate">{ch.name}</span>
              </button>
            ))}
          </div>

          {/* Direct Messages */}
          <div className="p-3 space-y-1">
            <div className="text-[10px] font-bold uppercase text-gray-400 px-2 mb-1">
              Direct Messages
            </div>
            {dmChannels.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setActiveChannelId(ch.id);
                  setCenterView("chat");
                }}
                className={`w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs ${
                  activeChannelId === ch.id && centerView === "chat"
                    ? "bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 font-semibold"
                    : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span className="truncate">{ch.name}</span>
              </button>
            ))}
          </div>
        </aside>

        {/* Left Resizer Handle */}
        <div
          onMouseDown={(e) => {
            const startX = e.clientX;
            const startW = leftWidth;
            const onMove = (ev: MouseEvent) =>
              setLeftWidth(Math.min(380, Math.max(200, startW + ev.clientX - startX)));
            const onUp = () => {
              window.removeEventListener("mousemove", onMove);
              window.removeEventListener("mouseup", onUp);
            };
            window.addEventListener("mousemove", onMove);
            window.addEventListener("mouseup", onUp);
          }}
          className="w-1 cursor-col-resize hover:bg-blue-400/50 transition-colors"
        />

        {/* Center Collaboration Area */}
        <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-gray-50 dark:bg-gray-900">
          {centerView === "chat" && activeChannel && (
            <ChannelChat
              workspaceId={workspaceId}
              channel={activeChannel}
              currentUser={currentUser}
              myRole={snapshot.myRole}
              members={snapshot.members}
              socket={socket}
            />
          )}

          {centerView === "docs" && (
            <WorkspaceDocsPanel
              workspaceId={workspaceId}
              documents={resources.documents}
              currentUser={currentUser}
              canEdit={canEdit}
              onCreated={() => void refreshWorkspace()}
            />
          )}

          {centerView === "tasks" && (
            <TasksPanel
              workspaceId={workspaceId}
              tasks={resources.tasks}
              members={snapshot.members}
              canEdit={canEditTasks}
              onSaved={(task) => setResources((previous) => ({
                ...previous,
                tasks: [task, ...previous.tasks.filter((item) => item.id !== task.id)],
              }))}
            />
          )}

          {centerView === "snippets" && (
            <SnippetsPanel
              workspaceId={workspaceId}
              snippets={resources.snippets}
              canEdit={canEdit}
              onRefresh={() => void refreshWorkspace()}
            />
          )}

          {centerView === "whiteboards" && (
            <WhiteboardPanel
              workspaceId={workspaceId}
              whiteboards={resources.whiteboards}
              canEdit={canEdit}
              socket={socket}
              onCreated={() => void refreshWorkspace()}
            />
          )}

          {centerView === "files" && (
            <FilesPanel
              workspaceId={workspaceId}
              attachments={resources.attachments}
              canEdit={canEdit}
              onRefresh={() => void refreshWorkspace()}
            />
          )}
        </main>

        {/* Right Resizer Handle */}
        <div
          onMouseDown={(e) => {
            const startX = e.clientX;
            const startW = rightWidth;
            const onMove = (ev: MouseEvent) =>
              setRightWidth(Math.min(420, Math.max(240, startW - (ev.clientX - startX))));
            const onUp = () => {
              window.removeEventListener("mousemove", onMove);
              window.removeEventListener("mouseup", onUp);
            };
            window.addEventListener("mousemove", onMove);
            window.addEventListener("mouseup", onUp);
          }}
          className="w-1 cursor-col-resize hover:bg-blue-400/50 transition-colors"
        />

        {/* Right Sidebar (Presence, Pinned Resources, Activity Log) */}
        <aside
          style={{ width: rightWidth }}
          className="hidden lg:flex shrink-0 border-l border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex-col overflow-hidden"
        >
          <div className="grid grid-cols-3 border-b border-gray-200 dark:border-gray-700 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setRightTab("members")}
              className={`py-2.5 flex items-center justify-center gap-1 ${
                rightTab === "members"
                  ? "border-b-2 border-blue-600 text-blue-600"
                  : "text-gray-500"
              }`}
            >
              <Users size={13} /> People
            </button>
            <button
              type="button"
              onClick={() => setRightTab("pinned")}
              className={`py-2.5 flex items-center justify-center gap-1 ${
                rightTab === "pinned"
                  ? "border-b-2 border-blue-600 text-blue-600"
                  : "text-gray-500"
              }`}
            >
              <Pin size={13} /> Pinned
            </button>
            <button
              type="button"
              onClick={() => setRightTab("activity")}
              className={`py-2.5 flex items-center justify-center gap-1 ${
                rightTab === "activity"
                  ? "border-b-2 border-blue-600 text-blue-600"
                  : "text-gray-500"
              }`}
            >
              <Activity size={13} /> Activity
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {rightTab === "members" && (
              <>
                <div className="px-2 py-1 rounded-lg bg-gray-50 dark:bg-gray-900 text-[11px] text-gray-500 flex items-center justify-between">
                  <span>{presenceByUser.size} online</span>
                  <span>{totalConnections} active connections</span>
                </div>
                {snapshot.members.map((m) => {
                  const pInfo = presenceByUser.get(m.userId);
                  const isOnline = Boolean(pInfo);
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between p-2 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-700/40"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative">
                          <div
                            className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold"
                            style={{ backgroundColor: m.user.color }}
                          >
                            {m.user.name.slice(0, 2).toUpperCase()}
                          </div>
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-gray-800 ${
                              isOnline ? "bg-emerald-500" : "bg-gray-400"
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">
                            {m.user.name}
                          </div>
                          <div className="text-[10px] text-gray-400">
                            {m.role.key} •{" "}
                            {isOnline
                              ? `Online${
                                  (pInfo?.connectionCount ?? 1) > 1
                                    ? ` (${pInfo?.connectionCount} tabs)`
                                    : ""
                                }`
                              : "Offline"}
                          </div>
                        </div>
                      </div>

                      {m.userId !== currentUser.id && (
                        <button
                          type="button"
                          disabled={openingDmId === m.userId}
                          onClick={() => void handleOpenDirectMessage(m.userId)}
                          className="text-[11px] px-2 py-1 rounded bg-gray-100 dark:bg-gray-700 hover:bg-blue-50 hover:text-blue-600 inline-flex items-center gap-1 disabled:opacity-60"
                        >
                          {openingDmId === m.userId && (
                            <Loader2 size={10} className="animate-spin" />
                          )}
                          DM
                        </button>
                      )}
                    </div>
                  );
                })}
              </>
            )}

            {rightTab === "pinned" && (
              <>
                {resources.pinnedMessages.length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-6">
                    No pinned messages yet. Hover a message to pin it.
                  </p>
                ) : (
                  resources.pinnedMessages.map((pm) => (
                    <div
                      key={pm.id}
                      className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 text-xs"
                    >
                      <div className="font-semibold text-gray-900 dark:text-white">
                        {pm.user.name} in #{pm.channel?.name ?? "chat"}
                      </div>
                      <p className="text-gray-700 dark:text-gray-300 mt-0.5">
                        {pm.text}
                      </p>
                    </div>
                  ))
                )}
              </>
            )}

            {rightTab === "activity" && (
              <>
                {snapshot.auditLogs.length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-6">
                    No activity logs visible for your role.
                  </p>
                ) : (
                  snapshot.auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="text-xs border-l-2 border-blue-500 pl-2.5 py-0.5"
                    >
                      <div className="font-semibold text-gray-800 dark:text-gray-200">
                        {log.action}
                      </div>
                      <div className="text-[11px] text-gray-400">
                        {log.actor.name} •{" "}
                        {new Date(log.createdAt).toLocaleString()}
                      </div>
                    </div>
                  ))
                )}
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Modals */}
      {createWsOpen && (
        <CreateWorkspaceModal onClose={() => setCreateWsOpen(false)} />
      )}
      {discoverOpen && (
        <DiscoverWorkspacesModal
          publicWorkspaces={publicWorkspaces}
          onClose={() => setDiscoverOpen(false)}
        />
      )}
      {discoverChannelsOpen && (
        <DiscoverChannelsModal
          workspaceId={workspaceId}
          onClose={() => setDiscoverChannelsOpen(false)}
          onJoined={(joinedId) => {
            void refreshWorkspace();
            setActiveChannelId(joinedId);
            setCenterView("chat");
          }}
        />
      )}
      {settingsOpen && (
        <WorkspaceSettingsModal
          workspace={snapshot.workspace}
          members={snapshot.members}
          myRole={snapshot.myRole}
          currentUserId={currentUser.id}
          onClose={() => setSettingsOpen(false)}
          onUpdated={() => void refreshWorkspace()}
        />
      )}
      {membersOpen && (
        <MembersPermissionsModal
          workspaceId={workspaceId}
          members={snapshot.members}
          clusters={snapshot.clusters}
          myRole={snapshot.myRole}
          currentUserId={currentUser.id}
          onClose={() => setMembersOpen(false)}
          onUpdated={() => void refreshWorkspace()}
        />
      )}
      {createClusterOpen && (
        <CreateClusterModal
          workspaceId={workspaceId}
          onClose={() => setCreateClusterOpen(false)}
          onCreated={() => void refreshWorkspace()}
        />
      )}
      {clusterManage && (
        <ClusterAccessModal
          cluster={clusterManage}
          workspaceMembers={snapshot.members}
          onClose={() => setClusterManage(null)}
          onUpdated={() => void refreshWorkspace()}
        />
      )}
      {createChannelOpen && (
        <CreateChannelModal
          workspaceId={workspaceId}
          clusters={snapshot.clusters}
          onClose={() => setCreateChannelOpen(false)}
          onCreated={() => void refreshWorkspace()}
        />
      )}
      {searchOpen && (
        <SearchModal
          workspaceId={workspaceId}
          onClose={() => setSearchOpen(false)}
        />
      )}
      {notificationsOpen && (
        <NotificationsModal
          workspaceId={workspaceId}
          notifications={notifications}
          onClose={() => setNotificationsOpen(false)}
          onMarkedRead={() => void refreshNotifications()}
        />
      )}
    </div>
  );
}
