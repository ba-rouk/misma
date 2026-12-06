import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const mcpServerDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");

async function getFreePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not allocate test port.");
  const port = address.port;
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

test("MCP HTTP resource challenges unauthenticated clients and publishes CORS-enabled resource metadata", async (t) => {
  const port = await getFreePort();
  const origin = "http://127.0.0.1:6274";
  const endpoint = `http://127.0.0.1:${port}`;
  const stderr: string[] = [];
  const child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    cwd: mcpServerDirectory,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
      SUPABASE_AUTH_ISSUER: "https://example.supabase.co/auth/v1",
      MCP_ENDPOINT_URL: endpoint + "/mcp",
      MCP_ALLOWED_ORIGINS: "https://misma.onrender.com,http://127.0.0.1:6274,http://localhost:6274",
    },
    stdio: ["ignore", "ignore", "pipe"],
  });
  child.stderr?.on("data", (chunk: Buffer) => stderr.push(chunk.toString()));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      await Promise.race([
        new Promise<void>((resolve) => child.once("exit", () => resolve())),
        delay(2_000),
      ]);
    }
  });

  let ready = false;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (child.exitCode !== null) break;
    try {
      const health = await fetch(endpoint + "/health");
      if (health.ok) {
        ready = true;
        break;
      }
    } catch {
      // The server is still starting.
    }
    await delay(100);
  }
  assert.equal(ready, true, "MCP test server failed to start: " + stderr.join(""));

  const metadata = await fetch(endpoint + "/.well-known/oauth-protected-resource/mcp", {
    headers: { Origin: origin },
  });
  assert.equal(metadata.status, 200);
  assert.equal(metadata.headers.get("access-control-allow-origin"), origin);
  const metadataBody = await metadata.json() as Record<string, unknown>;
  assert.equal(metadataBody.resource, endpoint + "/mcp");
  assert.deepEqual(metadataBody.authorization_servers, ["https://example.supabase.co/auth/v1"]);
  assert.deepEqual(metadataBody.bearer_methods_supported, ["header"]);
  assert.ok(Array.isArray(metadataBody.scopes_supported));

  const rootMetadata = await fetch(endpoint + "/.well-known/oauth-protected-resource");
  assert.equal(rootMetadata.status, 200);

  const unauthenticated = await fetch(endpoint + "/mcp", {
    method: "POST",
    headers: {
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
      Origin: origin,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "misma-auth-regression-test", version: "1.0.0" },
      },
    }),
  });
  assert.equal(unauthenticated.status, 401);
  const challenge = unauthenticated.headers.get("www-authenticate") ?? "";
  assert.match(challenge, /Bearer/i);
  assert.match(challenge, /resource_metadata=/);
  assert.match(challenge, /oauth-protected-resource\/mcp/);
  assert.equal(unauthenticated.headers.get("access-control-allow-origin"), origin);

  const invalidToken = await fetch(endpoint + "/mcp", {
    method: "POST",
    headers: {
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
      Authorization: "Bearer not-a-valid-jwt",
      Origin: origin,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "initialize",
      params: {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "misma-invalid-token-test", version: "1.0.0" },
      },
    }),
  });
  assert.equal(invalidToken.status, 401);
  assert.match(invalidToken.headers.get("www-authenticate") ?? "", /invalid_token/);
});
