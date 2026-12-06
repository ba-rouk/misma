# Misma MCP Server

A separate, read-only Model Context Protocol (MCP) service for exposing the authenticated user's Misma business information to ChatGPT, Claude, and other MCP-compatible AI clients.

It uses the existing Supabase Auth identity and the user's own OAuth access token for Postgres requests. It does **not** use a Supabase service-role key or AI-provider API keys.

## Exposed tools

| Tool | Purpose |
|---|---|
| `misma_get_profile` | Identify the Misma account represented by the connection |
| `misma_list_workspaces` | List workspaces the signed-in user belongs to |
| `misma_get_business_profile` | Retrieve an authorized workspace profile |
| `misma_search_business_knowledge` | Search approved Core.01 lessons and approved knowledge entries |
| `misma_search_products` | Search verified, website-indexed products |
| `misma_get_product_prices` | Retrieve stored prices for verified products |
| `misma_search_policies` | Search approved Core.01 policy lessons |
| `misma_search_faq` | Search approved Core.01 FAQ lessons |

The tools are read-only. If a user belongs to multiple workspaces, tools require an explicit `workspace_id`; the service never chooses an arbitrary workspace.

## Local development

Requirements: Node.js 22 or later.

1. Copy `.env.example` to `.env`.
2. Set `SUPABASE_PUBLISHABLE_KEY` to the publishable key from Supabase → Project Settings → API Keys.
3. Set `MCP_ENDPOINT_URL` to the public endpoint you intend to deploy. For local development, use an HTTPS tunnel before exercising OAuth; production tokens are resource-bound and will not accept a different resource URL.
4. Install and run:

```sh
npm install
npm run dev
npm test
npm run build
npm start
```

Health check: `GET /health`

MCP endpoint: `POST/GET/DELETE /mcp` (Streamable HTTP)

Protected resource metadata is served at the SDK-derived path and at `/.well-known/oauth-protected-resource`.

## Environment variables

| Name | Required | Description |
|---|---:|---|
| `SUPABASE_URL` | Yes | Existing Misma Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase publishable key (not a secret key) |
| `SUPABASE_AUTH_ISSUER` | No | Defaults to `SUPABASE_URL/auth/v1` |
| `MCP_ENDPOINT_URL` | Yes | Full public MCP URL, ending in `/mcp` |
| `PORT` | No | Render supplies this automatically |

Do not add a Supabase service-role/secret key, database password, JWT signing secret, Gemini/Groq/OpenAI key, or other model-provider credential to this service.

## Production setup

### 1. Apply the database migration

Apply `supabase/migrations/20261206090000_misma_mcp_oauth.sql` to the existing Misma Supabase project after reviewing it.

This migration:
- Creates a private allow-list of OAuth client IDs and their approved MCP resource URL.
- Adds `misma_mcp_access_token_hook(event jsonb)`, which adds the exact `resource` claim, includes that URL in `aud`, and sets `misma_mcp_read_only=true` only for an OAuth client that the user approved on Misma's consent page.
- Adds restrictive RLS policies to RLS-enabled public tables so explicitly approved Misma MCP OAuth tokens cannot INSERT, UPDATE or DELETE records. Other OAuth clients are not affected. Existing browser sessions keep their current policies.

### 2. Enable Supabase OAuth 2.1

In the Supabase project for Misma:

1. Open **Authentication → OAuth Server** and enable the OAuth 2.1 server.
2. Set the Authorization Path to `/oauth/consent`.
3. In **Authentication → URL Configuration**, confirm the Site URL is `https://misma.onrender.com` (or the actual production Misma app origin).
4. Enable the **Custom Access Token Hook** in **Authentication → Hooks**, selecting `public.misma_mcp_access_token_hook(event jsonb)`.\n5. Verify the project's JWT signing key is asymmetric (for example ES256 or RS256). Supabase requires asymmetric signing for OIDC ID tokens when requesting the `openid` scope. Check this before testing OAuth; changing signing keys can affect existing JWT consumers.
5. Keep OAuth client registration controlled. Register a public OAuth client for each integration client, and enable Dynamic Client Registration (DCR) for MCP clients. Misma only adds a client ID to the private allow-list after the user explicitly approves its request.

Supabase endpoints are project-specific and are published by its OAuth discovery document. Do not hard-code a client secret into the MCP server. Public clients use PKCE and do not have a client secret.

### 3. Deploy a separate Render Web Service

In Render:

1. Choose **New → Web Service** and connect `ba-rouk/misma`.
2. Select branch `main` after the pull request has been merged.
3. Set **Root Directory** to `mcp-server`.
4. Runtime: **Node**.
5. Build command: `npm install && npm run build`.
6. Start command: `npm start`.
7. Add environment variables:
   - `SUPABASE_URL` = `https://grlrrmebnthxguluybgb.supabase.co`
   - `SUPABASE_PUBLISHABLE_KEY` = your Supabase publishable key
   - `SUPABASE_AUTH_ISSUER` = `https://grlrrmebnthxguluybgb.supabase.co/auth/v1`
   - `MCP_ENDPOINT_URL` = the service's final public URL plus `/mcp`, for example `https://misma-mcp.onrender.com/mcp`
   - `NODE_ENV` = `production`
8. Deploy and test `https://YOUR-MCP-HOST/health`.

If Render assigns a different hostname, update `MCP_ENDPOINT_URL` and use that exact URL everywhere in the OAuth client allow-list.

### 4. Register the OAuth client and allow-list it

After creating the OAuth client in Supabase **Authentication → OAuth Apps**:

1. Use a **public client** with Authorization Code + PKCE.
2. Add the exact redirect URI presented by the AI platform's connector setup. Do not guess or reuse a redirect URI from another integration.
3. Copy the generated **Client ID**.
4. In Supabase SQL Editor, allow-list that client ID and the exact MCP endpoint:

```sql
insert into public.misma_mcp_oauth_clients (client_id, resource, label)
values (
  'PASTE_THE_OAUTH_CLIENT_ID_HERE',
  'https://misma-mcp.onrender.com/mcp',
  'ChatGPT Misma connector'
)
on conflict (client_id) do update
set resource = excluded.resource,
    label = excluded.label;
```

Use the same allow-list process for a separately registered Claude client. The resource URL must match `MCP_ENDPOINT_URL` character-for-character.

The consent page calls `misma_allow_mcp_oauth_client` with the OAuth client's ID and the configured MCP resource URL immediately before approval. The access-token hook then adds the resource, audience and read-only claims. The MCP service rejects tokens with a different issuer, subject, client ID, audience or resource, or without the read-only claim.

### 5. Connect from ChatGPT

Once the Render service is live and OAuth is configured:

1. Open ChatGPT's Apps / developer app connection interface.
2. Add a custom MCP app using `https://YOUR-MCP-HOST/mcp`.
3. Complete the OAuth connection. Misma redirects to `https://misma.onrender.com/oauth/consent`.
4. Sign in with the existing Misma account and approve the read-only connection.
5. Test `misma_list_workspaces`, then search approved knowledge and verified products.

For public directory distribution, complete OpenAI's separate app review and publishing requirements. Deploying the MCP endpoint does not automatically list the app publicly.

## Security notes

- Every request is checked with Supabase Auth `getUser(token)`; JWT claims are inspected only after Supabase validates the token.
- The same OAuth access token is forwarded to Supabase PostgREST, so RLS applies as the connected user.
- The server never uses a service-role key.
- Workspace IDs are checked against `workspace_members` for every workspace-scoped tool.
- OAuth client tokens are made read-only at the database RLS layer, not merely by hiding write tools from the MCP client.
- Product results are restricted to `website_content_items.source_verified = true`.
- Knowledge results are restricted to approved lessons and approved knowledge entries.
- Do not enable write tools until a separate permission model, consent copy, audit trail and explicit RLS rules are designed and tested.

## Checks

```sh
npm test
npm run build
```

Run the service through the official MCP Inspector before connecting a production AI client.
