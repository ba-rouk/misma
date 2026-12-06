import test from "node:test";
import assert from "node:assert/strict";
import { isAuthorizedMismaMcpToken, readScopes } from "../src/security.js";

const expected = {
  issuer: "https://project.supabase.co/auth/v1",
  resource: "https://misma-mcp.onrender.com/mcp",
  nowSeconds: 1_800_000_000,
};

const validClaims = {
  iss: expected.issuer,
  sub: "00000000-0000-4000-8000-000000000001",
  role: "authenticated",
  exp: expected.nowSeconds + 300,
  client_id: "registered-misma-client",
  resource: expected.resource,
  aud: ["authenticated", expected.resource],
  misma_mcp_read_only: true,
};

test("accepts a valid, resource-bound, read-only Misma token", () => {
  assert.equal(isAuthorizedMismaMcpToken(validClaims, expected), true);
});

test("rejects tokens issued for another resource", () => {
  assert.equal(
    isAuthorizedMismaMcpToken({ ...validClaims, resource: "https://another.example/mcp" }, expected),
    false,
  );
  assert.equal(
    isAuthorizedMismaMcpToken({ ...validClaims, aud: "authenticated" }, expected),
    false,
  );
});

test("rejects a token without the Misma read-only claim", () => {
  assert.equal(
    isAuthorizedMismaMcpToken({ ...validClaims, misma_mcp_read_only: false }, expected),
    false,
  );
});

test("rejects tokens without an OAuth client id", () => {
  const { client_id: _clientId, ...claims } = validClaims;
  assert.equal(isAuthorizedMismaMcpToken(claims, expected), false);
});

test("rejects expired or wrong-issuer tokens", () => {
  assert.equal(
    isAuthorizedMismaMcpToken({ ...validClaims, exp: expected.nowSeconds }, expected),
    false,
  );
  assert.equal(
    isAuthorizedMismaMcpToken({ ...validClaims, iss: "https://other.example" }, expected),
    false,
  );
});

test("reads scopes from either supported token representation", () => {
  assert.deepEqual(readScopes({ scope: "openid profile" }), ["openid", "profile"]);
  assert.deepEqual(readScopes({ scopes: ["openid", "profile"] }), ["openid", "profile"]);
});
