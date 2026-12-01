import { createClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { WORKSPACE_COOKIE, workspaceLandingPath } from "@/lib/auth/navigation";
import EntryRedirect from "@/components/auth/EntryRedirect";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return <EntryRedirect to="/login" />;
  }

  const workspaces = await prisma.workspace.findMany({
    where: {
      isArchived: false,
      OR: [{ ownerId: user.id }, { members: { some: { userId: user.id } } }],
    },
    select: { id: true },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
  });
  const cookieStore = await cookies();
  return <EntryRedirect to={workspaceLandingPath(user.id, workspaces, cookieStore.get(WORKSPACE_COOKIE)?.value)} />;
}
