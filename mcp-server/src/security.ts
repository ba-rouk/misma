export interface MismaMcpClaims {
  iss?: unknown;
  sub?: unknown;
  role?: unknown;
  exp?: unknown;
  client_id?: unknown;
  resource?: unknown;
  aud?: unknown;
  misma_mcp_read_only?: unknown;
  scope?: unknown;
  scopes?: unknown;
}

export interface TokenExpectation {
  issuer: string;
  resource: string;
  nowSeconds?: number;
}

export function isAuthorizedMismaMcpToken(
  claims: MismaMcpClaims,
  expected: TokenExpectation,
): boolean {
  const now = expected.nowSeconds ?? Math.floor(Date.now() / 1000);
  const expiry = typeof claims.exp === "number" ? claims.exp : Number.NaN;

  const audiences = Array.isArray(claims.aud)
    ? claims.aud
    : typeof claims.aud === "string"
      ? [claims.aud]
      : [];

  return (
    audiences.includes(expected.resource) &&
    claims.iss === expected.issuer &&
    typeof claims.sub === "string" &&
    claims.sub.length > 0 &&
    claims.role === "authenticated" &&
    Number.isFinite(expiry) &&
    expiry > now &&
    typeof claims.client_id === "string" &&
    claims.client_id.length > 0 &&
    claims.resource === expected.resource &&
    claims.misma_mcp_read_only === true
  );
}

export function readScopes(claims: MismaMcpClaims): string[] {
  const value = claims.scope ?? claims.scopes;
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string" && item.length > 0);
  }
  if (typeof value === "string") {
    return value.trim().split(" ").filter(Boolean);
  }
  return [];
}
