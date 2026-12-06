import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { RequestHandler } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import * as z from "zod/v4";
import {
  createMcpHandler,
  McpServer,
  OAuthError,
  OAuthErrorCode,
  type AuthInfo,
} from "@modelcontextprotocol/server";
import {
  createMcpExpressApp,
  getOAuthProtectedResourceMetadataUrl,
  requireBearerAuth,
  type OAuthTokenVerifier,
} from "@modelcontextprotocol/express";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { isAuthorizedMismaMcpToken, readScopes, type MismaMcpClaims } from "./security.js";

const SUPABASE_URL = withoutTrailingSlash(requiredEnv("SUPABASE_URL"));
const SUPABASE_PUBLISHABLE_KEY = requiredEnv("SUPABASE_PUBLISHABLE_KEY");
const SUPABASE_AUTH_ISSUER = withoutTrailingSlash(
  process.env.SUPABASE_AUTH_ISSUER || SUPABASE_URL + "/auth/v1"
);
const MCP_ENDPOINT_URL = new URL(requiredEnv("MCP_ENDPOINT_URL"));
const MCP_RESOURCE_URL = withoutTrailingSlash(MCP_ENDPOINT_URL.toString());
const PORT = Number(process.env.PORT || 10000);

if (MCP_ENDPOINT_URL.protocol !== "https:" && process.env.NODE_ENV === "production") {
  throw new Error("MCP_ENDPOINT_URL must use HTTPS in production.");
}
if (MCP_ENDPOINT_URL.pathname !== "/mcp" || MCP_ENDPOINT_URL.search || MCP_ENDPOINT_URL.hash) {
  throw new Error("MCP_ENDPOINT_URL must be the full HTTPS endpoint ending in /mcp.");
}
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("PORT must be a valid TCP port.");
}

const resourceMetadataUrl = new URL(getOAuthProtectedResourceMetadataUrl(MCP_ENDPOINT_URL).toString());
const authorizationServer = SUPABASE_AUTH_ISSUER;
const SUPABASE_JWKS_URL = new URL(SUPABASE_URL + "/auth/v1/.well-known/jwks.json");
const supabaseJwks = createRemoteJWKSet(SUPABASE_JWKS_URL);

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value || value.startsWith("replace_with_")) {
    throw new Error("Missing required environment variable: " + name);
  }
  return value;
}

function withoutTrailingSlash(value: string): string {
  return value.endsWith("/") ? value.slice(0, -1) : value;
}

function userScopedSupabase(accessToken: string): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: { Authorization: "Bearer " + accessToken },
    },
  });
}

const verifier: OAuthTokenVerifier = {
  async verifyAccessToken(token: string): Promise<AuthInfo> {
    try {
      // Verify the JWT signature against the project's public JWKS. No shared
      // JWT signing secret or service-role credential is stored by this service.
      const { payload } = await jwtVerify(token, supabaseJwks, {
        issuer: SUPABASE_AUTH_ISSUER,
        audience: MCP_RESOURCE_URL,
        algorithms: ["ES256", "RS256"],
      });
      const claims = payload as MismaMcpClaims;
      if (
        !isAuthorizedMismaMcpToken(claims, {
          issuer: SUPABASE_AUTH_ISSUER,
          resource: MCP_RESOURCE_URL,
        }) ||
        typeof claims.sub !== "string"
      ) {
        throw new Error("The token is not authorized for this Misma MCP resource.");
      }

      const expiry = Number(claims.exp);
      const clientId = String(claims.client_id);
      const resource = new URL(String(claims.resource));

      return {
        token,
        clientId,
        scopes: readScopes(claims),
        expiresAt: expiry,
        resource,
        resourceMetadataUrl: resourceMetadataUrl.toString(),
        extra: {
          userId: claims.sub,
        },
      };
    } catch {
      throw new OAuthError(OAuthErrorCode.InvalidToken, "A valid Misma OAuth token is required.");
    }
  },
};

const readOnlySecurity = {
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
  },
  _meta: {
    securitySchemes: [
      {
        type: "oauth2",
        scopes: ["openid", "profile"],
      },
    ],
  },
} as const;

function jsonText(value: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
  };
}

function toolError(message: string) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
  };
}

function serverForRequest({ authInfo }: { authInfo?: AuthInfo }): McpServer {
  const userId = authInfo?.extra?.userId;
  // An unauthenticated client may discover tool schemas, but no handler returns
  // user data unless the request passed the OAuth bearer-token verifier.
  const db = authInfo?.token ? userScopedSupabase(authInfo.token) : null;
  const server = new McpServer({ name: "misma", version: "0.1.0" });

  async function memberWorkspaceIds(): Promise<string[]> {
    if (!db || typeof userId !== "string") {
      throw new Error("Misma authentication is required.");
    }
    const { data, error } = await db
      .from("workspace_members")
      .select("workspace_id")
      .eq("user_id", userId);

    if (error) throw new Error("Could not load your Misma workspace access.");
    return [...new Set((data ?? []).map((row: { workspace_id: string }) => row.workspace_id))];
  }

  async function resolveWorkspace(requestedId?: string): Promise<string> {
    const memberships = await memberWorkspaceIds();
    if (memberships.length === 0) throw new Error("This Misma account has no workspace membership.");

    if (requestedId) {
      if (!memberships.includes(requestedId)) {
        throw new Error("You do not have access to the requested Misma workspace.");
      }
      return requestedId;
    }

    if (memberships.length === 1) return memberships[0];
    throw new Error("This account belongs to multiple workspaces. Supply workspace_id to select one.");
  }

  server.registerTool(
    "misma_list_workspaces",
    {
      ...readOnlySecurity,
      description: "List the Misma workspaces that the authenticated user belongs to. Does not reveal workspaces belonging to other users.",
      inputSchema: z.object({}),
    },
    async () => {
      if (!db || typeof userId !== "string") return toolError("Misma authentication context is missing.");
      try {
        const ids = await memberWorkspaceIds();
        if (!ids.length) return jsonText({ workspaces: [] });
        const { data, error } = await db
          .from("workspaces")
          .select("id,name,location,description,opening_hours,primary_language")
          .in("id", ids)
          .order("created_at", { ascending: true });
        if (error) throw error;
        return jsonText({ workspaces: data ?? [] });
      } catch {
        return toolError("Could not load the Misma workspaces for this account.");
      }
    },
  );

  server.registerTool(
    "misma_get_business_profile",
    {
      ...readOnlySecurity,
      description: "Get the authenticated user's business profile from a workspace they belong to.",
      inputSchema: z.object({
        workspace_id: z.string().uuid().optional().describe("Required when the user belongs to more than one workspace."),
      }),
    },
    async ({ workspace_id }) => {
      if (!db || typeof userId !== "string") return toolError("Misma authentication context is missing.");
      try {
        const workspaceId = await resolveWorkspace(workspace_id);
        const { data, error } = await db
          .from("workspaces")
          .select("id,name,location,description,opening_hours,primary_language")
          .eq("id", workspaceId)
          .maybeSingle();
        if (error || !data) throw new Error("Business profile not found.");
        return jsonText(data);
      } catch (cause) {
        return toolError(cause instanceof Error ? cause.message : "Could not retrieve the business profile.");
      }
    },
  );

  server.registerTool(
    "misma_search_business_knowledge",
    {
      ...readOnlySecurity,
      description: "Search approved Core.01 lessons and owner-approved knowledge entries for the selected Misma workspace. Results are limited to verified workspace data.",
      inputSchema: z.object({
        query: z.string().trim().min(2).max(160),
        workspace_id: z.string().uuid().optional(),
        room_key: z.enum([
          "business_profile", "products", "prices", "customers", "policies",
          "faq", "orders", "staff", "procedures", "general",
        ]).optional(),
      }),
    },
    async ({ query, workspace_id, room_key }) => {
      if (!db || typeof userId !== "string") return toolError("Misma authentication context is missing.");
      try {
        const workspaceId = await resolveWorkspace(workspace_id);
        const term = query.trim();
        let lessonsQuery = db
          .from("core_01_lessons")
          .select("room_key,lesson,confidence,updated_at")
          .eq("workspace_id", workspaceId)
          .eq("status", "approved")
          .ilike("lesson", "%" + term + "%")
          .order("confidence", { ascending: false })
          .limit(10);
        if (room_key) lessonsQuery = lessonsQuery.eq("room_key", room_key);

        const knowledgeByQuestion = db
          .from("knowledge_entries")
          .select("question,answer,created_at")
          .eq("workspace_id", workspaceId)
          .eq("approved", true)
          .ilike("question", "%" + term + "%")
          .order("created_at", { ascending: false })
          .limit(10);
        const knowledgeByAnswer = db
          .from("knowledge_entries")
          .select("question,answer,created_at")
          .eq("workspace_id", workspaceId)
          .eq("approved", true)
          .ilike("answer", "%" + term + "%")
          .order("created_at", { ascending: false })
          .limit(10);

        const [lessons, questions, answers] = await Promise.all([
          lessonsQuery,
          knowledgeByQuestion,
          knowledgeByAnswer,
        ]);
        if (lessons.error || questions.error || answers.error) {
          throw new Error("Knowledge search could not be completed.");
        }

        const seen = new Set<string>();
        const approvedEntries = [...(questions.data ?? []), ...(answers.data ?? [])]
          .filter((row) => {
            const key = row.question + "\\n" + row.answer;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .slice(0, 10);

        return jsonText({
          query: term,
          room_key: room_key ?? "all",
          core01_lessons: lessons.data ?? [],
          approved_knowledge_entries: approvedEntries,
          note: "Only approved knowledge is returned. No result means Misma has no matching approved record.",
        });
      } catch (cause) {
        return toolError(cause instanceof Error ? cause.message : "Knowledge search failed.");
      }
    },
  );

  server.registerTool(
    "misma_search_products",
    {
      ...readOnlySecurity,
      description: "Search verified product items indexed from websites connected to the selected Misma workspace. Returns only real stored product records.",
      inputSchema: z.object({
        query: z.string().trim().min(2).max(160),
        workspace_id: z.string().uuid().optional(),
      }),
    },
    async ({ query, workspace_id }) => {
      if (!db || typeof userId !== "string") return toolError("Misma authentication context is missing.");
      try {
        const workspaceId = await resolveWorkspace(workspace_id);
        const { data, error } = await db
          .from("website_content_items")
          .select("name,description,image_url,item_url,price_text,source_page_url,updated_at")
          .eq("workspace_id", workspaceId)
          .eq("item_type", "product")
          .eq("source_verified", true)
          .ilike("name", "%" + query.trim() + "%")
          .order("updated_at", { ascending: false })
          .limit(20);
        if (error) throw new Error("Product search is not available.");
        return jsonText({
          query: query.trim(),
          products: data ?? [],
          note: "Only verified products indexed by Misma are returned. Do not invent missing products, images or prices.",
        });
      } catch (cause) {
        return toolError(cause instanceof Error ? cause.message : "Product search failed.");
      }
    },
  );

  server.registerTool(
    "misma_get_product_prices",
    {
      ...readOnlySecurity,
      description: "Retrieve stored prices for verified products indexed from connected websites. An empty price_text means no price was stored.",
      inputSchema: z.object({
        product_name: z.string().trim().min(2).max(160),
        workspace_id: z.string().uuid().optional(),
      }),
    },
    async ({ product_name, workspace_id }) => {
      if (!db || typeof userId !== "string") return toolError("Misma authentication context is missing.");
      try {
        const workspaceId = await resolveWorkspace(workspace_id);
        const { data, error } = await db
          .from("website_content_items")
          .select("name,price_text,item_url,source_page_url,updated_at")
          .eq("workspace_id", workspaceId)
          .eq("item_type", "product")
          .eq("source_verified", true)
          .ilike("name", "%" + product_name.trim() + "%")
          .order("updated_at", { ascending: false })
          .limit(20);
        if (error) throw new Error("Product prices are not available.");
        return jsonText({
          product_name: product_name.trim(),
          prices: data ?? [],
          note: "Return the stored price as recorded. Do not calculate or fabricate prices when the source has none.",
        });
      } catch (cause) {
        return toolError(cause instanceof Error ? cause.message : "Could not retrieve product prices.");
      }
    },
  );

  server.registerTool(
    "misma_search_policies",
    {
      ...readOnlySecurity,
      description: "Search approved Core.01 business policy lessons for the selected Misma workspace.",
      inputSchema: z.object({
        query: z.string().trim().min(2).max(160),
        workspace_id: z.string().uuid().optional(),
      }),
    },
    async ({ query, workspace_id }) => {
      if (!db || typeof userId !== "string") return toolError("Misma authentication context is missing.");
      try {
        const workspaceId = await resolveWorkspace(workspace_id);
        const { data, error } = await db
          .from("core_01_lessons")
          .select("lesson,confidence,updated_at")
          .eq("workspace_id", workspaceId)
          .eq("room_key", "policies")
          .eq("status", "approved")
          .ilike("lesson", "%" + query.trim() + "%")
          .order("confidence", { ascending: false })
          .limit(10);
        if (error) throw new Error("Policy search is not available.");
        return jsonText({
          query: query.trim(),
          approved_policies: data ?? [],
          note: "Only approved policy lessons are returned. Do not invent policy terms.",
        });
      } catch (cause) {
        return toolError(cause instanceof Error ? cause.message : "Policy search failed.");
      }
    },
  );

  server.registerTool(
    "misma_search_faq",
    {
      ...readOnlySecurity,
      description: "Search approved FAQ lessons stored in Misma Core.01 for the selected workspace.",
      inputSchema: z.object({
        query: z.string().trim().min(2).max(160),
        workspace_id: z.string().uuid().optional(),
      }),
    },
    async ({ query, workspace_id }) => {
      if (!db || typeof userId !== "string") return toolError("Misma authentication context is missing.");
      try {
        const workspaceId = await resolveWorkspace(workspace_id);
        const { data, error } = await db
          .from("core_01_lessons")
          .select("lesson,confidence,updated_at")
          .eq("workspace_id", workspaceId)
          .eq("room_key", "faq")
          .eq("status", "approved")
          .ilike("lesson", "%" + query.trim() + "%")
          .order("confidence", { ascending: false })
          .limit(10);
        if (error) throw new Error("FAQ search is not available.");
        return jsonText({
          query: query.trim(),
          approved_faq: data ?? [],
          note: "Only approved FAQ lessons are returned. Do not invent answers.",
        });
      } catch (cause) {
        return toolError(cause instanceof Error ? cause.message : "FAQ search failed.");
      }
    },
  );

  return server;
}

const mcpAuth = requireBearerAuth({
  verifier,
  requiredScopes: ["openid", "profile"],
  resourceMetadataUrl: resourceMetadataUrl.toString(),
  expectedResource: MCP_ENDPOINT_URL,
});
const app = createMcpExpressApp({
  host: "0.0.0.0",
  allowedHosts: [MCP_ENDPOINT_URL.hostname],
});

// Browser-based MCP clients must present an explicitly allowed Origin. Native
// and server-to-server clients without an Origin header remain supported.
const allowedOrigins = new Set(
  (process.env.MCP_ALLOWED_ORIGINS ||
    "https://misma.onrender.com,http://127.0.0.1:6274,http://localhost:6274")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);
const corsMiddleware: RequestHandler = (request, response, next) => {
  const origin = request.headers.origin;
  if (origin) {
    if (!allowedOrigins.has(origin)) {
      response.status(403).json({ error: "Origin not allowed." });
      return;
    }
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
  }
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  response.setHeader(
    "Access-Control-Allow-Headers",
    "Accept, Authorization, Content-Type, Mcp-Session-Id, MCP-Protocol-Version",
  );
  response.setHeader("Access-Control-Expose-Headers", "WWW-Authenticate, Mcp-Session-Id");
  if (request.method === "OPTIONS") {
    response.status(204).end();
    return;
  }
  next();
};
app.use(corsMiddleware);

const protectedResourceMetadata = {
  resource: MCP_RESOURCE_URL,
  authorization_servers: [authorizationServer],
  scopes_supported: ["openid", "profile", "email"],
  bearer_methods_supported: ["header"],
};

app.get(resourceMetadataUrl.pathname, (_request, response) => {
  response.setHeader("Cache-Control", "public, max-age=300");
  response.json(protectedResourceMetadata);
});

// Also publish the host-root metadata path used by common MCP clients.
app.get("/.well-known/oauth-protected-resource", (_request, response) => {
  response.setHeader("Cache-Control", "public, max-age=300");
  response.json(protectedResourceMetadata);
});

app.get("/health", (_request, response) => {
  response.status(200).json({ ok: true, service: "misma-mcp", status: "ready" });
});

const mcpNodeHandler = toNodeHandler(createMcpHandler(serverForRequest));
// The entire MCP resource is protected, including initialize and tools/list.
// Missing or invalid bearer tokens receive the HTTP 401 challenge that starts
// the OAuth authorization flow in MCP clients.
app.all("/mcp", mcpAuth, (request, response) => {
  void mcpNodeHandler(request, response, request.body);
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("Misma MCP server listening on port " + PORT);
  console.log("MCP endpoint: " + MCP_ENDPOINT_URL.toString());
  console.log("OAuth resource metadata: " + resourceMetadataUrl.toString());
});
