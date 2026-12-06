# Misma MCP Server

A separate, read-only Model Context Protocol (MCP) service for exposing the authenticated user's Misma business information to ChatGPT, Claude, and other MCP-compatible AI clients.

It uses the existing Supabase Auth identity and the user's own OAuth access token for Postgres requests. It does **not** use a Supabase service-role key or AI-provider API keys.

## Exposed tools

| Tool | Purpose |
|---|---|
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

Protected resource metadata is served at the SDK-derived path (for example, `/.well-known/oauth-protected-resource/mcp`) and at `/.well-known/oauth-protected-resource`. Every request to `/mcp`, including initialization and tool discovery, requires a valid Bearer token. Missing or invalid tokens receive an HTTP 401 `WWW-Authenticate` challenge that directs the client to the protected-resource metadata.

## Environment variables

| Name | Required | Description |
|---|---:|---|
| `SUPABASE_URL` | Yes | Existing Misma Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase publishable key (not a secret key) |
| `SUPABASE_AUTH_ISSUER` | No | Defaults to `SUPABASE_URL/auth/v1` |
| `MCP_ALLOWED_ORIGINS` | No | Comma-separated browser origins; defaults to the Misma dashboard and local Inspector origins |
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
3. Enable **Dynamic Client Registration** because MCP clients such as ChatGPT register their own OAuth client during connection. Review registered clients and revoke unwanted grants.
4. In **Authentication → URL Configuration**, confirm the Site URL is `https://misma.onrender.com` (or the actual production Misma app origin).
5. Enable the **Custom Access Token Hook** in **Authentication → Hooks**, selecting `public.misma_mcp_access_token_hook(event jsonb)`.
6. Verify the project's JWT signing key is asymmetric (ES256 or RS256). Supabase requires asymmetric signing for OIDC ID tokens because this connector requests the `openid` scope. Check this before testing OAuth; changing signing keys can affect existing JWT consumers.

Supabase publishes OAuth and OIDC discovery metadata from project-specific endpoints. The connector uses Authorization Code + PKCE. No OAuth client secret is stored in the MCP service.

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
8. Add `NEXT_PUBLIC_MISMA_MCP_ENDPOINT_URL` to the **existing Misma dashboard Render service** with the same public MCP URL, then redeploy the dashboard so the consent page can add the OAuth client to the allow-list.
9. Deploy and test `https://YOUR-MCP-HOST/health`.

If Render assigns a different hostname, update `MCP_ENDPOINT_URL` and use that exact URL everywhere in the OAuth client allow-list.

### 4. OAuth client registration and user consent

No fixed ChatGPT client ID or client secret needs to be generated or entered manually.

1. Enable Dynamic Client Registration in Supabase as described above.
2. When ChatGPT starts the connection, Supabase registers its OAuth client and redirect URI.
3. Supabase redirects the user to `https://misma.onrender.com/oauth/consent` with an `authorization_id`.
4. The signed-in user reviews the requesting app and explicitly approves or denies access.
5. On approval, the Misma consent page records that OAuth client ID against the exact configured MCP resource URL. The Supabase token hook then adds the resource, audience and read-only claims.
6. The MCP server rejects tokens whose issuer, subject, client ID, audience, resource or read-only claim does not match.

The `NEXT_PUBLIC_MISMA_MCP_ENDPOINT_URL` value in the main Misma Render service must exactly match `MCP_ENDPOINT_URL` in the MCP Render service, including `/mcp`.

### 5. Connect from ChatGPT

Once the Render service is live and OAuth is configured:

1. Open ChatGPT's Apps / developer app connection interface.
2. Add a custom MCP app using `https://YOUR-MCP-HOST/mcp`.
3. Complete the OAuth connection. Misma redirects to `https://misma.onrender.com/oauth/consent`.
4. Sign in with the existing Misma account and approve the read-only connection.
5. Test `misma_list_workspaces`, then search approved knowledge and verified products.

For public directory distribution, complete OpenAI's separate app review and publishing requirements. Deploying the MCP endpoint does not automatically list the app publicly.

## Security notes

- Every request to `/mcp`, including initialization and tool discovery, must carry a valid Bearer token. Missing or invalid tokens receive an HTTP 401 `WWW-Authenticate` challenge.
- Every request's JWT signature is verified against the Supabase project's public JWKS, with issuer, audience, expiration and signing-algorithm checks before the claims are used.
- Browser origins are restricted by `MCP_ALLOWED_ORIGINS`; CORS exposes the authentication challenge header to allowed browser clients.
- The same OAuth access token is forwarded to Supabase PostgREST, so RLS applies as the connected user.
- The server never uses a service-role key.
- Workspace IDs are checked against `workspace_members` for every workspace-scoped tool.
- Only OAuth tokens carrying the Misma-specific `misma_mcp_read_only=true` claim are made read-only by restrictive database RLS policies; normal dashboard sessions and unrelated OAuth clients retain their existing policies.
- Product results are restricted to `website_content_items.source_verified = true`.
- Knowledge results are restricted to approved lessons and approved knowledge entries.
- Do not enable write tools until a separate permission model, consent copy, audit trail and explicit RLS rules are designed and tested.

## Checks

```sh
npm test
npm run build
```

Run the service through the official MCP Inspector before connecting a production AI client.
