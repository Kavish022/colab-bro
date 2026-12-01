export type RoleKey = "OWNER" | "ADMIN" | "MODERATOR" | "MEMBER" | "GUEST";

export type ChannelPermissionKey =
  | "message:send"
  | "call:join"
  | "screen:share"
  | "member:invite"
  | "channel:manage"
  | "message:moderate";

export type ChannelPermissionMap = Record<ChannelPermissionKey, boolean>;

export interface UserBrief {
  id: string;
  name: string;
  email?: string;
  avatarUrl?: string | null;
  color: string;
}

export interface WorkspaceSummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  visibility: "PUBLIC" | "PRIVATE";
  isArchived: boolean;
  ownerId: string;
  role: RoleKey;
  counts?: { members: number; clusters: number; channels: number };
}

export interface WorkspaceMemberItem {
  id: string;
  userId: string;
  joinedAt: string;
  role: { id: string; key: RoleKey; name: string; rank: number };
  user: UserBrief & { lastSeenAt?: string | null };
}

export interface ClusterItem {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  description: string;
  isPrivate: boolean;
  members: Array<{ userId: string; role: { key: RoleKey } }>;
}

export interface ChannelItem {
  id: string;
  workspaceId: string;
  clusterId: string | null;
  name: string;
  topic: string;
  type: "PUBLIC" | "PRIVATE" | "DIRECT";
  isRestricted?: boolean;
  dmKey: string | null;
}

export interface OnlinePresenceItem {
  userId: string;
  name: string;
  email: string;
  color: string;
  avatarUrl: string | null;
  status: "online" | "away";
  connectionCount?: number;
  connectedAt: string;
}

export interface MessageAttachmentItem {
  id: string;
  fileName: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
}

export interface ChatMessageItem {
  id: string;
  workspaceId: string | null;
  channelId: string | null;
  parentId: string | null;
  sequence?: number;
  clientMessageId?: string | null;
  optimistic?: boolean;
  text: string;
  mentions: string[];
  isPinned: boolean;
  editedAt: string | null;
  createdAt: string;
  user: UserBrief;
  reactions: Array<{
    id: string;
    emoji: string;
    userId: string;
    user: { id: string; name: string };
  }>;
  receipts: Array<{
    userId: string;
    status: "DELIVERED" | "READ";
    readAt: string | null;
  }>;
  attachments: MessageAttachmentItem[];
  _count: { replies: number };
}

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  status: "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  clusterId: string | null;
  assigneeId: string | null;
  isPinned: boolean;
  dueDate: string | null;
  updatedAt: string;
  creator: UserBrief;
  assignee: UserBrief | null;
}

export interface SnippetItem {
  id: string;
  title: string;
  language: string;
  code: string;
  clusterId: string | null;
  isPinned: boolean;
  updatedAt: string;
  author: UserBrief;
}

export interface WhiteboardItem {
  id: string;
  title: string;
  elements: WhiteboardElement[];
  clusterId: string | null;
  isPinned: boolean;
  updatedAt: string;
  createdBy: UserBrief;
}

export interface WhiteboardElement {
  id: string;
  type: "stroke" | "rect" | "ellipse" | "arrow" | "note";
  color: string;
  strokeWidth?: number;
  points?: Array<{ x: number; y: number }>;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  x2?: number;
  y2?: number;
  text?: string;
  updatedAt?: number;
}

export interface DocumentItem {
  id: string;
  title: string;
  clusterId: string | null;
  isPinned: boolean;
  updatedAt: string;
  owner: UserBrief;
}

export interface NotificationItem {
  id: string;
  workspaceId: string | null;
  type: string;
  title: string;
  body: string;
  link: string;
  readAt: string | null;
  createdAt: string;
  actor: UserBrief | null;
}

export interface AuditLogItem {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  actor: UserBrief;
}
