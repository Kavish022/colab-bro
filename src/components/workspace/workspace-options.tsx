"use client";

import {
  CheckCircle2,
  Eye,
  Globe,
  Lock,
  Shield,
  ShieldCheck,
  User,
  UserCheck,
} from "lucide-react";
import type { SelectOption } from "@/components/ui";
import type { RoleKey } from "@/types/workspace";

export const WORKSPACE_VISIBILITY_OPTIONS: SelectOption<"PRIVATE" | "PUBLIC">[] = [
  {
    value: "PRIVATE",
    label: "Private Workspace",
    description: "Invite only — hidden from public workspace browsing",
    icon: <Lock size={15} />,
  },
  {
    value: "PUBLIC",
    label: "Public Workspace",
    description: "Discoverable in the public directory",
    icon: <Globe size={15} />,
  },
];

export const WORKSPACE_JOIN_POLICY_OPTIONS: SelectOption<
  "APPROVAL_REQUIRED" | "OPEN"
>[] = [
  {
    value: "APPROVAL_REQUIRED",
    label: "Approval Required",
    description: "Users send join requests for Owner or Admin review",
    icon: <UserCheck size={15} />,
  },
  {
    value: "OPEN",
    label: "Open Join",
    description: "Any signed-in user can join immediately",
    icon: <CheckCircle2 size={15} />,
  },
];

export const ASSIGNABLE_ROLE_OPTIONS: SelectOption<
  Exclude<RoleKey, "OWNER">
>[] = [
  {
    value: "ADMIN",
    label: "Admin",
    description: "Manage members, clusters, and settings",
    icon: <ShieldCheck size={14} />,
  },
  {
    value: "MODERATOR",
    label: "Moderator",
    description: "Moderate conversations and approve requests",
    icon: <Shield size={14} />,
  },
  {
    value: "MEMBER",
    label: "Member",
    description: "Participate in assigned clusters & channels",
    icon: <User size={14} />,
  },
  {
    value: "GUEST",
    label: "Guest",
    description: "Limited access to shared channels & resources",
    icon: <Eye size={14} />,
  },
];
