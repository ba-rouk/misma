import { getSupabaseClientForToken } from "../supabase";


export async function ensureWebsiteWorkspace(token: string, websiteConnectionId: string) {
  const db = getSupabaseClientForToken(token);
  const { data: userData, error: userError } = await db.auth.getUser(token);
  if (userError || !userData.user) throw new Error("Your session expired. Please sign in again.");

  const { data: website, error: websiteError } = await db
    .from("website_connections")
    .select("workspace_id")
    .eq("id", websiteConnectionId)
    .is("widget_deleted_at", null)
    .maybeSingle();
  if (websiteError || !website?.workspace_id) throw new Error("Connected website not found or you do not have access to it.");

  return ensureWorkspace(token, String(website.workspace_id));
}

export async function ensureWorkspace(
  token: string,
  requestedWorkspaceId?: string,
  allowSupportAccess = false,
) {
  const db = getSupabaseClientForToken(token);
  const { data: userData, error: userError } = await db.auth.getUser(token);
  if (userError || !userData.user) throw new Error("Your session expired. Please sign in again.");

  let membershipQuery = db
    .from("workspace_members")
    .select("workspace_id, role")
    .eq("user_id", userData.user.id);
  if (requestedWorkspaceId) membershipQuery = membershipQuery.eq("workspace_id", requestedWorkspaceId);
  const { data: membership, error: membershipError } = await membershipQuery
    .limit(1)
    .maybeSingle();
  if (membershipError) {
    const message = String(membershipError.message || "Workspace membership could not be read.");
    if (/JWT issued at future/i.test(message)) {
      throw new Error("Supabase rejected your session because its token timestamp is ahead of the API/database clock. This is a time-synchronization issue, not a missing or deleted workspace. Refresh the page; if it continues, sign out and back in.");
    }
    throw new Error(`Could not load your workspace: ${message}`);
  }

  if (membership) {
    const { data: supportAccess, error: supportError } = await db
      .from("workspace_staff_access")
      .select("title")
      .eq("workspace_id", membership.workspace_id)
      .eq("user_id", userData.user.id)
      .maybeSingle();
    if (supportError) {
      throw new Error(`Could not verify your workspace permissions: ${supportError.message}`);
    }
    if (supportAccess) {
      if (!allowSupportAccess) {
        throw new Error("This account can only access Customers and Notifications.");
      }
      return {
        db,
        user: userData.user,
        workspaceId: membership.workspace_id as string,
        isSupport: true,
        staffTitle: String(supportAccess.title || "Customer support"),
      };
    }

    return {
      db,
      user: userData.user,
      workspaceId: membership.workspace_id as string,
      isSupport: false,
      staffTitle: null,
    };
  }

  // A missing membership is a first-use/recovery state for a normal signed-in
  // account, not a reason to block dashboard bootstrap. Support users are
  // identified by an existing workspace_staff_access row above; otherwise
  // provision (or recover) the user's own default workspace.
  const { data: workspaceId, error: createWorkspaceError } = await db.rpc("create_misma_workspace");
  if (createWorkspaceError || !workspaceId) {
    throw new Error(`Could not create your workspace: ${createWorkspaceError?.message || "No workspace returned"}`);
  }
  return { db, user: userData.user, workspaceId: workspaceId as string, isSupport: false, staffTitle: null };
}
