import { createClient } from "npm:@supabase/supabase-js@2";

type AnyRecord = Record<string, unknown>;
const allowedOrigins = new Set([
  "https://misma.onrender.com",
  "http://localhost:5173",
  "http://localhost:3000",
]);

function cors(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(body: AnyRecord, status: number, origin: string): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors(origin),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name) || "";
  if (!value) throw new Error("Server configuration is incomplete.");
  return value;
}

function clients(token: string) {
  const url = requiredEnv("SUPABASE_URL");
  const publicKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || requiredEnv("SUPABASE_ANON_KEY");
  const serviceKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
  const userDb = createClient(url, publicKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: "Bearer " + token } },
  });
  const adminDb = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { userDb, adminDb };
}

function parseBearer(request: Request): string {
  const header = request.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || "";
}

async function requireOwner(adminDb: ReturnType<typeof createClient>, workspaceId: string, userId: string) {
  const { data: workspace, error } = await adminDb
    .from("workspaces")
    .select("id,owner_id")
    .eq("id", workspaceId)
    .maybeSingle();
  if (error) throw new Error("Could not verify workspace ownership.");
  if (!workspace || workspace.owner_id !== userId) {
    throw new Error("Only the workspace owner can manage staff accounts or delete this account.");
  }
  return workspace;
}


async function requireWorkspaceMember(
  adminDb: ReturnType<typeof createClient>,
  workspaceId: string,
  userId: string,
) {
  const { data: membership, error } = await adminDb
    .from("workspace_members")
    .select("workspace_id,role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("Could not verify workspace membership.");
  if (!membership) throw new Error("You do not have access to this workspace.");

  const { data: supportAccess, error: supportError } = await adminDb
    .from("workspace_staff_access")
    .select("title")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (supportError) throw new Error("Could not verify workspace permissions.");

  return {
    membership,
    isSupport: Boolean(supportAccess),
    staffTitle: supportAccess ? String(supportAccess.title || "Customer support") : null,
  };
}

function checked<T>(data: T | null, error: { message?: string } | null, label: string): T {
  if (error) throw new Error("Could not load " + label + ".");
  if (data === null) throw new Error("Could not load " + label + ".");
  return data;
}

function cleanConversationTitle(value: unknown): string {
  const cleaned = String(value ?? "")
    .replace(/^(?:(?:customer|visitor|user|human|contact|lead)\\s*(?::|#|-)\\s*)+/i, "")
    .replace(/\\s+/g, " ")
    .trim();
  if (!cleaned || /^(?:customer|visitor|user|human|contact|lead)(?:\\s*[:#-].*)?$/i.test(cleaned)) return "";
  if (/^(?:customer|visitor|user|human)[-_ ]+[0-9a-f-]{6,}$/i.test(cleaned)) return "";
  return cleaned.slice(0, 72);
}

async function resolveWorkspace(
  adminDb: ReturnType<typeof createClient>,
  userId: string,
  requestedWorkspaceId?: string,
) {
  const membershipsQuery = adminDb
    .from("workspace_members")
    .select("workspace_id,role")
    .eq("user_id", userId)
    .limit(50);
  const { data: memberships, error } = await membershipsQuery;
  if (error) {
    console.error("[misma-workspace-admin] Workspace membership lookup failed.", error.code || "unknown", error.message || "");
    if (error.code === "PGRST303" || /JWT issued at future/i.test(error.message || "")) {
      throw new Error("Supabase temporarily rejected the workspace database request (PGRST303). Your existing Misma workspace and its data are safe; no new workspace was created. The Supabase PostgREST service needs an infrastructure upgrade to version 14.18 or newer.");
    }
    throw new Error("Misma could not verify this account's workspace access. Please try again.");
  }

  let membershipRows = memberships ?? [];
  if (!membershipRows.length) {
    // Recover or provision the account's default workspace automatically.
    // The SECURITY DEFINER function restores an owner membership when the
    // workspace already exists, and only creates one when no workspace exists.
    const { data: recoveredWorkspaceId, error: recoveryError } = await adminDb.rpc(
      "ensure_misma_workspace_for_user",
      { target_user_id: userId },
    );
    if (recoveryError || typeof recoveredWorkspaceId !== "string") {
      console.error("[misma-workspace-admin] Automatic workspace recovery failed.", recoveryError?.code || "unknown", recoveryError?.message || "");
      throw new Error("Misma could not automatically restore this account's workspace access. Your existing workspace data has not been deleted.");
    }
    membershipRows = [{ workspace_id: recoveredWorkspaceId }];
  }

  const uniqueIds = [...new Set(membershipRows.map((row: AnyRecord) => String(row.workspace_id)))];
  const workspaceId = requestedWorkspaceId || uniqueIds[0];
  if (!uniqueIds.includes(workspaceId)) throw new Error("You do not have access to the selected workspace.");
  const access = await requireWorkspaceMember(adminDb, workspaceId, userId);
  return { workspaceId, ...access };
}

async function loadWorkspaceBootstrap(
  adminDb: ReturnType<typeof createClient>,
  workspaceId: string,
  isSupport: boolean,
  staffTitle: string | null,
) {
  if (isSupport) {
    const [workspaceResult, customersResult, handoffsResult, notificationsResult] = await Promise.all([
      adminDb.from("workspaces").select("id,name").eq("id", workspaceId).single(),
      adminDb.from("contacts").select("id,name,email,phone,source,orders_count,lifetime_value_rwf,last_interaction")
        .eq("workspace_id", workspaceId).order("last_interaction", { ascending: false }),
      adminDb.from("human_requests").select("id,conversation_id,contact_id,visitor_name,visitor_email,visitor_phone,reason,status,created_at,handled_at,contacts(name,email,phone)")
        .eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
      adminDb.from("workspace_notifications").select("id,notification_type,title,body,conversation_id,contact_id,human_request_id,website_connection_id,is_read,created_at")
        .eq("workspace_id", workspaceId).eq("notification_type", "human_request")
        .order("created_at", { ascending: false }).limit(200),
    ]);
    return {
      workspace: checked(workspaceResult.data, workspaceResult.error, "workspace"),
      conversations: [],
      orders: [],
      knowledge: [],
      pendingKnowledge: [],
      customers: checked(customersResult.data, customersResult.error, "customers"),
      assets: [],
      unreadVisitorMessages: [],
      unreadVisitorCount: 0,
      websites: [],
      handoffs: checked(handoffsResult.data, handoffsResult.error, "customer handoffs"),
      notifications: checked(notificationsResult.data, notificationsResult.error, "notifications"),
      products: [],
      channelConnections: [],
      accessMode: "support",
      staffTitle,
    };
  }

  const [workspaceResult, conversationsResult, ordersResult, knowledgeResult, pendingKnowledgeResult,
    customersResult, websitesResult, handoffsResult, notificationsResult, productsResult, channelConnectionsResult] =
    await Promise.all([
      adminDb.from("workspaces").select("id,name,location,description,opening_hours,primary_language").eq("id", workspaceId).single(),
      adminDb.from("conversations").select("id,channel,latest_text,status,updated_at,group_name,contact_id,website_connection_id,incognito")
        .eq("workspace_id", workspaceId).order("updated_at", { ascending: false }).limit(200),
      adminDb.from("orders").select("id,item,total_rwf,status,created_at,contacts(name)")
        .eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
      adminDb.from("knowledge_entries").select("id,question,answer,source_type,source_ref,website_connection_id,room_id")
        .eq("workspace_id", workspaceId).eq("approved", true).order("id", { ascending: false }),
      adminDb.from("knowledge_entries").select("id,question,answer,source_type,source_ref,website_connection_id,room_id,created_at")
        .eq("workspace_id", workspaceId).eq("approved", false).order("id", { ascending: false }),
      adminDb.from("contacts").select("id,name,email,phone,source,orders_count,lifetime_value_rwf,last_interaction")
        .eq("workspace_id", workspaceId).order("last_interaction", { ascending: false }),
      adminDb.from("website_connections").select("id,name,website_url,domain,public_key,widget_public_key,core_room_id,theme,theme_schema_version,theme_updated_at,theme_suggestions,detected_platform,instagram_url,whatsapp_country_code,whatsapp_number,whatsapp_message,gmail_address,widget_deleted_at,status,last_seen_at,last_scanned_at,created_at")
        .eq("workspace_id", workspaceId).is("widget_deleted_at", null).order("created_at", { ascending: false }),
      adminDb.from("human_requests").select("id,conversation_id,contact_id,visitor_name,visitor_email,visitor_phone,reason,status,created_at,handled_at,conversations(channel,latest_text,updated_at),contacts(name,email,phone)")
        .eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
      adminDb.from("workspace_notifications").select("id,notification_type,title,body,conversation_id,contact_id,human_request_id,website_connection_id,is_read,created_at")
        .eq("workspace_id", workspaceId).eq("notification_type", "human_request")
        .order("created_at", { ascending: false }).limit(200),
      adminDb.from("products_services").select("id,item_type,name,description,price_text,active,created_from,created_at")
        .eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
      adminDb.from("channel_connections").select("id,channel,provider,display_name,external_id,phone_number,status,created_at")
        .eq("workspace_id", workspaceId),
    ]);

  const workspace = checked(workspaceResult.data, workspaceResult.error, "workspace");
  const rawConversations = checked(conversationsResult.data, conversationsResult.error, "conversations");
  const websites = checked(websitesResult.data, websitesResult.error, "connected websites");
  const visitorConversationIds = rawConversations
    .filter((conversation: AnyRecord) => String(conversation.channel || "").trim().toLowerCase() !== "dashboard")
    .map((conversation: AnyRecord) => Number(conversation.id));

  let unreadVisitorCount = 0;
  let unreadVisitorMessages: AnyRecord[] = [];
  if (visitorConversationIds.length) {
    const { data: unreadRows, count, error } = await adminDb.from("messages")
      .select("id,conversation_id,text,created_at", { count: "exact" })
      .in("conversation_id", visitorConversationIds)
      .eq("role", "customer").eq("is_voice", false).is("read_at", null)
      .order("created_at", { ascending: false }).limit(50);
    if (error) throw new Error("Could not load unread visitor messages.");
    unreadVisitorCount = count ?? 0;
    const conversationById = new Map<number, AnyRecord>(
      rawConversations.map((conversation: AnyRecord) => [Number(conversation.id), conversation] as const),
    );
    unreadVisitorMessages = (unreadRows ?? []).map((message: AnyRecord) => {
      const conversationId = Number(message.conversation_id);
      const conversation = conversationById.get(conversationId);
      return {
        id: Number(message.id),
        conversationId,
        text: String(message.text || ""),
        created_at: String(message.created_at || ""),
        channel: String(conversation?.channel || "Website"),
        conversationTitle: cleanConversationTitle(conversation?.latest_text) || "Website visitor",
      };
    });
  }

  const conversations = rawConversations.map((conversation: AnyRecord) => ({
    id: conversation.id,
    channel: conversation.channel,
    text: conversation.latest_text,
    status: conversation.status,
    updated_at: conversation.updated_at,
    name: cleanConversationTitle(conversation.latest_text) || "New chat",
    group_name: conversation.group_name || null,
  }));
  const orders = checked(ordersResult.data, ordersResult.error, "orders").map((order: AnyRecord) => ({
    id: String(order.id),
    item: order.item,
    total_rwf: order.total_rwf,
    status: order.status,
    created_at: order.created_at,
    customer: Array.isArray(order.contacts) ? order.contacts[0]?.name || "Customer" : order.contacts?.name || "Customer",
  }));

  return {
    workspace,
    conversations,
    orders,
    knowledge: checked(knowledgeResult.data, knowledgeResult.error, "approved knowledge"),
    pendingKnowledge: checked(pendingKnowledgeResult.data, pendingKnowledgeResult.error, "pending knowledge"),
    customers: checked(customersResult.data, customersResult.error, "customers"),
    assets: [],
    unreadVisitorMessages,
    unreadVisitorCount,
    websites,
    handoffs: checked(handoffsResult.data, handoffsResult.error, "customer handoffs"),
    notifications: checked(notificationsResult.data, notificationsResult.error, "notifications"),
    products: checked(productsResult.data, productsResult.error, "products and services"),
    channelConnections: checked(channelConnectionsResult.data, channelConnectionsResult.error, "connected channels"),
    accessMode: "owner",
    staffTitle: null,
  };
}


async function loadWorkspaceAssets(
  adminDb: ReturnType<typeof createClient>,
  workspaceId: string,
) {
  const [conversationsResult, libraryFilesResult] = await Promise.all([
    adminDb.from("conversations").select("id").eq("workspace_id", workspaceId)
      .order("updated_at", { ascending: false }).limit(200),
    adminDb.from("workspace_library_files")
      .select("id,storage_path,file_name,mime_type,file_size,created_at")
      .eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(200),
  ]);
  const conversations = checked(conversationsResult.data, conversationsResult.error, "workspace conversations");
  const libraryFiles = checked(libraryFilesResult.data, libraryFilesResult.error, "workspace library files");
  const conversationIds = conversations.map((conversation: AnyRecord) => conversation.id);
  const assetRowsResult = conversationIds.length
    ? await adminDb.from("messages").select("id,conversation_id,role,text,created_at,attachments")
      .in("conversation_id", conversationIds).order("id", { ascending: false }).limit(250)
    : { data: [], error: null };
  if (assetRowsResult.error) throw new Error("Could not load workspace attachments.");

  const conversationAssets: AnyRecord[] = [];
  for (const row of assetRowsResult.data ?? []) {
    const attachments: unknown[] = Array.isArray(row.attachments) ? row.attachments : [];
    for (let index = 0; index < attachments.length; index += 1) {
      const item = attachments[index];
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const attachment = item as AnyRecord;
      const kind = typeof attachment.kind === "string" ? attachment.kind : "file";
      if (kind === "video-frame" || kind === "video-job") continue;
      const path = typeof attachment.path === "string" && attachment.path.startsWith(workspaceId + "/")
        ? attachment.path : "";
      const originalUrl = typeof attachment.url === "string" && /^https:\/\//i.test(attachment.url)
        ? attachment.url : "";
      if (!path && !originalUrl) continue;
      let url = originalUrl;
      if (path) {
        const { data: signed } = await adminDb.storage.from("misma-media").createSignedUrl(path, 3600);
        if (signed?.signedUrl) url = signed.signedUrl;
      }
      if (!url) continue;
      conversationAssets.push({
        id: String(row.id) + "-" + index,
        messageId: Number(row.id),
        conversationId: Number(row.conversation_id),
        role: String(row.role || ""),
        text: String(row.text || ""),
        created_at: String(row.created_at || ""),
        kind,
        name: typeof attachment.name === "string" ? attachment.name : "Workspace file",
        mimeType: typeof attachment.mimeType === "string" ? attachment.mimeType : "",
        size: typeof attachment.size === "number" && Number.isFinite(attachment.size) ? attachment.size : 0,
        path,
        url,
      });
    }
  }

  const libraryAssets = await Promise.all(libraryFiles.map(async (row: AnyRecord) => {
    const { data: signed, error } = await adminDb.storage.from("misma-media").createSignedUrl(String(row.storage_path), 3600);
    if (error || !signed?.signedUrl) return null;
    const mimeType = String(row.mime_type || "application/octet-stream");
    const kind = mimeType.startsWith("image/") ? "image" : mimeType.startsWith("video/") ? "video" : "file";
    return {
      id: "library-" + String(row.id),
      libraryFileId: String(row.id),
      messageId: 0,
      conversationId: 0,
      role: "library",
      text: "",
      created_at: String(row.created_at || ""),
      kind,
      name: String(row.file_name || "Library file"),
      mimeType,
      size: Number(row.file_size || 0),
      path: String(row.storage_path || ""),
      url: signed.signedUrl,
    };
  }));
  return { assets: [...conversationAssets, ...libraryAssets.filter(Boolean)] };
}

async function loadWorkspaceLiveUpdates(
  adminDb: ReturnType<typeof createClient>,
  workspaceId: string,
  isSupport: boolean,
  staffTitle: string | null,
) {
  if (isSupport) {
    const [handoffsResult, notificationsResult, customersResult] = await Promise.all([
      adminDb.from("human_requests").select("id,conversation_id,contact_id,visitor_name,visitor_email,visitor_phone,reason,status,created_at,handled_at,contacts(name,email,phone)")
        .eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
      adminDb.from("workspace_notifications").select("id,notification_type,title,body,conversation_id,contact_id,human_request_id,website_connection_id,is_read,created_at")
        .eq("workspace_id", workspaceId).eq("notification_type", "human_request")
        .order("created_at", { ascending: false }).limit(200),
      adminDb.from("contacts").select("id,name,email,phone,source,orders_count,lifetime_value_rwf,last_interaction")
        .eq("workspace_id", workspaceId).order("last_interaction", { ascending: false }),
    ]);
    return {
      websites: [],
      handoffs: checked(handoffsResult.data, handoffsResult.error, "customer handoffs"),
      notifications: checked(notificationsResult.data, notificationsResult.error, "notifications"),
      customers: checked(customersResult.data, customersResult.error, "customers"),
      conversations: [],
      channelConnections: [],
      unreadVisitorMessages: [],
      unreadVisitorCount: 0,
      accessMode: "support",
      staffTitle,
    };
  }

  const [websitesResult, handoffsResult, notificationsResult, customersResult, conversationsResult, channelsResult] =
    await Promise.all([
      adminDb.from("website_connections").select("id,name,website_url,domain,public_key,status,last_seen_at,last_scanned_at,created_at")
        .eq("workspace_id", workspaceId).is("widget_deleted_at", null).order("created_at", { ascending: false }),
      adminDb.from("human_requests").select("id,conversation_id,contact_id,visitor_name,visitor_email,visitor_phone,reason,status,created_at,handled_at,conversations(channel,latest_text,updated_at),contacts(name,email,phone)")
        .eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
      adminDb.from("workspace_notifications").select("id,notification_type,title,body,conversation_id,contact_id,human_request_id,website_connection_id,is_read,created_at")
        .eq("workspace_id", workspaceId).eq("notification_type", "human_request")
        .order("created_at", { ascending: false }).limit(200),
      adminDb.from("contacts").select("id,name,email,phone,source,orders_count,lifetime_value_rwf,last_interaction")
        .eq("workspace_id", workspaceId).order("last_interaction", { ascending: false }),
      adminDb.from("conversations").select("id,channel,latest_text,status,updated_at,group_name")
        .eq("workspace_id", workspaceId).order("updated_at", { ascending: false }).limit(200),
      adminDb.from("channel_connections").select("id,channel,provider,display_name,external_id,phone_number,status,created_at")
        .eq("workspace_id", workspaceId),
    ]);

  const conversations = checked(conversationsResult.data, conversationsResult.error, "conversations");
  const visitorConversationIds = conversations
    .filter((conversation: AnyRecord) => String(conversation.channel || "").trim().toLowerCase() !== "dashboard")
    .map((conversation: AnyRecord) => Number(conversation.id));
  let unreadVisitorCount = 0;
  let unreadVisitorMessages: AnyRecord[] = [];
  if (visitorConversationIds.length) {
    const { data: unreadRows, count, error } = await adminDb.from("messages")
      .select("id,conversation_id,text,created_at", { count: "exact" })
      .in("conversation_id", visitorConversationIds).eq("role", "customer")
      .eq("is_voice", false).is("read_at", null)
      .order("created_at", { ascending: false }).limit(50);
    if (error) throw new Error("Could not load unread visitor messages.");
    unreadVisitorCount = count ?? 0;
    const conversationById = new Map<number, AnyRecord>(
      conversations.map((conversation: AnyRecord) => [Number(conversation.id), conversation] as const),
    );
    unreadVisitorMessages = (unreadRows ?? []).map((message: AnyRecord) => {
      const conversationId = Number(message.conversation_id);
      const conversation = conversationById.get(conversationId);
      return {
        id: Number(message.id),
        conversationId,
        text: String(message.text || ""),
        created_at: String(message.created_at || ""),
        channel: String(conversation?.channel || "Website"),
        conversationTitle: cleanConversationTitle(conversation?.latest_text) || "Website visitor",
      };
    });
  }

  return {
    websites: checked(websitesResult.data, websitesResult.error, "connected websites"),
    handoffs: checked(handoffsResult.data, handoffsResult.error, "customer handoffs"),
    notifications: checked(notificationsResult.data, notificationsResult.error, "notifications"),
    customers: checked(customersResult.data, customersResult.error, "customers"),
    conversations,
    channelConnections: checked(channelsResult.data, channelsResult.error, "connected channels"),
    unreadVisitorMessages,
    unreadVisitorCount,
    accessMode: "owner",
    staffTitle: null,
  };
}

async function loadConversationMessages(
  adminDb: ReturnType<typeof createClient>,
  workspaceId: string,
  conversationId: number,
) {
  const { data: conversation, error: conversationError } = await adminDb.from("conversations")
    .select("id,channel,latest_text,status,created_at,updated_at")
    .eq("workspace_id", workspaceId).eq("id", conversationId).maybeSingle();
  if (conversationError || !conversation) throw new Error("Conversation not found.");
  const { data: messages, error: messagesError } = await adminDb.from("messages")
    .select("id,conversation_id,role,text,created_at,attachments")
    .eq("conversation_id", conversationId).eq("is_voice", false).order("id", { ascending: true });
  if (messagesError) throw new Error("Could not load conversation messages.");
  const mappedMessages = await Promise.all((messages ?? []).map(async (message: AnyRecord) => {
    const attachments = Array.isArray(message.attachments)
      ? await Promise.all(message.attachments.map(async (item: AnyRecord) => {
          if (!item || typeof item !== "object" || typeof item.path !== "string" ||
              !item.path.startsWith(workspaceId + "/")) return item;
          const { data: signed } = await adminDb.storage.from("misma-media").createSignedUrl(item.path, 3600);
          return { ...item, ...(signed?.signedUrl ? { url: signed.signedUrl } : {}) };
        }))
      : [];
    return {
      id: String(message.id),
      role: message.role,
      text: message.text,
      created_at: message.created_at,
      attachments,
    };
  }));
  return { conversation, messages: mappedMessages };
}

async function loadConversationActivity(
  adminDb: ReturnType<typeof createClient>,
  workspaceId: string,
  conversationId: number,
  afterMessageId: number,
) {
  const { data: conversation, error: conversationError } = await adminDb.from("conversations")
    .select("id,channel,status,visitor_typing_until")
    .eq("workspace_id", workspaceId).eq("id", conversationId).maybeSingle();
  if (conversationError || !conversation) throw new Error("Conversation not found.");
  if (String(conversation.channel || "").toLowerCase() !== "website") {
    throw new Error("Live customer activity is available for website conversations only.");
  }
  const { data: messages, error } = await adminDb.from("messages")
    .select("id,role,text,created_at,attachments")
    .eq("conversation_id", conversationId).eq("is_voice", false)
    .in("role", ["customer", "ai", "human"]).gt("id", afterMessageId)
    .order("id", { ascending: true }).limit(30);
  if (error) throw new Error("Could not refresh the customer conversation.");
  return {
    conversation: {
      id: Number(conversation.id),
      status: String(conversation.status || ""),
      visitorTypingUntil: conversation.visitor_typing_until ?? null,
    },
    messages: (messages ?? []).map((message: AnyRecord) => ({
      id: String(message.id), role: message.role, text: String(message.text || ""),
      created_at: String(message.created_at || ""),
      attachments: Array.isArray(message.attachments) ? message.attachments : [],
    })),
  };
}

async function createDashboardConversation(
  adminDb: ReturnType<typeof createClient>,
  workspaceId: string,
  title?: string,
) {
  const { data, error } = await adminDb.from("conversations").insert({
    workspace_id: workspaceId,
    channel: "Dashboard",
    latest_text: title || "New chat",
    status: "AI",
  }).select("id,channel,latest_text,status,created_at,updated_at").single();
  if (error || !data) throw new Error("Could not start conversation.");
  return { conversation: data };
}

async function listWorkspaceFiles(
  adminDb: ReturnType<typeof createClient>,
  workspaceId: string,
): Promise<string[]> {
  const storage = adminDb.storage.from("misma-media");
  const files: string[] = [];

  const walk = async (folder: string): Promise<void> => {
    let offset = 0;
    while (true) {
      const { data, error } = await storage.list(folder, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
      if (error) throw new Error("Could not prepare your stored files for account deletion.");
      const entries = data || [];
      for (const entry of entries) {
        const path = folder ? folder + "/" + entry.name : entry.name;
        if (entry.id) {
          files.push(path);
        } else {
          await walk(path);
        }
      }
      if (entries.length < 1000) break;
      offset += entries.length;
    }
  };

  await walk(workspaceId);
  return files;
}

async function removeWorkspaceFiles(
  adminDb: ReturnType<typeof createClient>,
  workspaceId: string,
): Promise<void> {
  const files = await listWorkspaceFiles(adminDb, workspaceId);
  const storage = adminDb.storage.from("misma-media");
  for (let index = 0; index < files.length; index += 100) {
    const batch = files.slice(index, index + 100);
    const { error } = await storage.remove(batch);
    if (error) {
      throw new Error("Could not remove all workspace files. Your account has not been deleted.");
    }
  }
}

async function createSupportUser(
  adminDb: ReturnType<typeof createClient>,
  ownerId: string,
  workspaceId: string,
  input: AnyRecord,
) {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";

  if (name.length < 2 || name.length > 80) throw new Error("Enter a name between 2 and 80 characters.");
  if (title.length < 2 || title.length > 60) throw new Error("Enter a staff role between 2 and 60 characters.");
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error("Enter a valid staff email address.");
  if (password.length < 8 || password.length > 128) throw new Error("Use a password between 8 and 128 characters.");

  const { data: created, error: createError } = await adminDb.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name, name },
  });
  if (createError || !created.user) {
    throw new Error(createError?.message || "Could not create this staff account.");
  }

  const userId = created.user.id;
  const { error: memberError } = await adminDb.from("workspace_members").insert({
    workspace_id: workspaceId,
    user_id: userId,
    role: "member",
  });
  if (memberError) {
    await adminDb.auth.admin.deleteUser(userId);
    throw new Error(memberError.message.includes("duplicate") ? "This account is already connected to the workspace." : "Could not add this staff account to the workspace.");
  }

  const { error: accessError } = await adminDb.from("workspace_staff_access").insert({
    workspace_id: workspaceId,
    user_id: userId,
    title,
    role: "support",
    created_by: ownerId,
  });
  if (accessError) {
    await adminDb.from("workspace_members").delete().eq("workspace_id", workspaceId).eq("user_id", userId);
    await adminDb.auth.admin.deleteUser(userId);
    throw new Error("Could not assign the restricted support role.");
  }

  await adminDb.from("audit_events").insert({
    workspace_id: workspaceId,
    event_type: "workspace.support_user_created",
    entity_id: userId,
    payload: { email, title },
  });

  return { userId, email, name, title };
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin") || "";
  if (!allowedOrigins.has(origin)) return new Response("Origin not allowed", { status: 403 });
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);

  try {
    const token = parseBearer(request);
    if (!token) return json({ error: "Sign in to continue." }, 401, origin);

    const { userDb, adminDb } = clients(token);
    const { data: authData, error: authError } = await userDb.auth.getUser(token);
    const user = authData.user;
    if (authError || !user) return json({ error: "Your sign-in session has expired." }, 401, origin);

    const body = await request.json() as AnyRecord;
    const action = typeof body.action === "string" ? body.action : "";
    const workspaceIdInput = typeof body.workspaceId === "string" ? body.workspaceId : "";

    if (["dashboard-bootstrap", "workspace-live-updates", "conversation-messages", "conversation-activity", "create-conversation", "workspace-assets", "mark-human-request-read", "mark-visitor-messages-read"].includes(action)) {
      const resolved = await resolveWorkspace(adminDb, user.id, workspaceIdInput || undefined);
      const { workspaceId, isSupport, staffTitle } = resolved;
      if (action === "dashboard-bootstrap") {
        const data = await loadWorkspaceBootstrap(adminDb, workspaceId, isSupport, staffTitle);
        return json({ ok: true, data, workspaceId }, 200, origin);
      }
      if (action === "workspace-live-updates") {
        const data = await loadWorkspaceLiveUpdates(adminDb, workspaceId, isSupport, staffTitle);
        return json({ ok: true, data, workspaceId }, 200, origin);
      }
      if (action === "workspace-assets") {
        if (isSupport) return json({ error: "Customer-support accounts cannot access the private media library." }, 403, origin);
        const data = await loadWorkspaceAssets(adminDb, workspaceId);
        return json({ ok: true, data, workspaceId }, 200, origin);
      }
      if (action === "mark-human-request-read") {
        const notificationId = Number(body.notificationId);
        if (!Number.isSafeInteger(notificationId) || notificationId < 1) return json({ error: "Choose a valid notification." }, 400, origin);
        const { data: notification, error } = await adminDb.from("workspace_notifications")
          .update({ is_read: true })
          .eq("id", notificationId).eq("workspace_id", workspaceId)
          .eq("notification_type", "human_request").select("id").maybeSingle();
        if (error || !notification) return json({ error: "Notification not found." }, 404, origin);
        return json({ ok: true, data: { ok: true, notificationId: Number(notification.id) }, workspaceId }, 200, origin);
      }
      if (action === "mark-visitor-messages-read") {
        if (isSupport) return json({ error: "Customer-support accounts cannot access visitor conversations." }, 403, origin);
        const conversationId = Number(body.conversationId);
        if (!Number.isSafeInteger(conversationId) || conversationId < 1) return json({ error: "Choose a valid conversation." }, 400, origin);
        const { data: conversation, error: conversationError } = await adminDb.from("conversations")
          .select("id").eq("id", conversationId).eq("workspace_id", workspaceId).maybeSingle();
        if (conversationError || !conversation) return json({ error: "Conversation not found." }, 404, origin);
        const { data: markedMessages, error } = await adminDb.from("messages")
          .update({ read_at: new Date().toISOString() })
          .eq("conversation_id", conversationId).eq("role", "customer")
          .eq("is_voice", false).is("read_at", null).select("id");
        if (error) return json({ error: "Could not mark visitor messages as read." }, 500, origin);
        return json({ ok: true, data: { ok: true, markedCount: markedMessages?.length ?? 0 }, workspaceId }, 200, origin);
      }
      if (action === "conversation-messages") {
        if (isSupport) return json({ error: "Customer-support accounts cannot access private conversations." }, 403, origin);
        const conversationId = Number(body.conversationId);
        if (!Number.isSafeInteger(conversationId) || conversationId < 1) return json({ error: "Choose a valid conversation." }, 400, origin);
        const data = await loadConversationMessages(adminDb, workspaceId, conversationId);
        return json({ ok: true, data, workspaceId }, 200, origin);
      }
      if (action === "conversation-activity") {
        if (isSupport) return json({ error: "Customer-support accounts cannot access private conversations." }, 403, origin);
        const conversationId = Number(body.conversationId);
        const afterMessageId = Number(body.afterMessageId || 0);
        if (!Number.isSafeInteger(conversationId) || conversationId < 1 || !Number.isSafeInteger(afterMessageId) || afterMessageId < 0) {
          return json({ error: "Choose a valid conversation activity cursor." }, 400, origin);
        }
        const data = await loadConversationActivity(adminDb, workspaceId, conversationId, afterMessageId);
        return json({ ok: true, data, workspaceId }, 200, origin);
      }
      if (action === "create-conversation") {
        if (isSupport) return json({ error: "Customer-support accounts cannot create private conversations." }, 403, origin);
        const title = typeof body.title === "string" ? body.title.slice(0, 240) : undefined;
        const data = await createDashboardConversation(adminDb, workspaceId, title);
        return json({ ok: true, data, workspaceId }, 200, origin);
      }
    }

    const workspaceId = workspaceIdInput;
    if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) return json({ error: "Choose a valid workspace." }, 400, origin);
    await requireOwner(adminDb, workspaceId, user.id);

    if (action === "create-support-user") {
      const staff = await createSupportUser(adminDb, user.id, workspaceId, body);
      return json({ ok: true, staff }, 200, origin);
    }

    if (action === "delete-account") {
      if (body.confirmation !== "DELETE") {
        return json({ error: "Confirm account deletion before continuing." }, 400, origin);
      }

      // Storage ownership must be cleared before deleting the Auth user. All
      // workspace objects in Misma's media bucket use the workspace UUID prefix.
      await removeWorkspaceFiles(adminDb, workspaceId);

      const { error: deleteError } = await adminDb.auth.admin.deleteUser(user.id);
      if (deleteError) {
        return json({ error: "Stored workspace files were removed, but the account could not be deleted. Contact support before retrying." }, 502, origin);
      }
      return json({ ok: true, deleted: true }, 200, origin);
    }

    return json({ error: "Unsupported workspace action." }, 400, origin);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Could not complete the request.";
    const isPostgrestClockSkew = /PGRST303|JWT issued at future/i.test(message);
    console.error("Misma workspace admin action failed:", message);
    return json({ error: message }, isPostgrestClockSkew ? 503 : 400, origin);
  }
});
