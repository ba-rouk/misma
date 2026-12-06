import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getSupabaseClient, getSupabaseConfig } from "../lib/supabase";
import { MismaIcon } from "../components/misma-icon";

type AuthorizationDetails = {
  authorization_id?: string;
  redirect_url?: string;
  scope?: string;
  client?: {
    id?: string;
    name?: string;
    uri?: string;
    logo_uri?: string;
  };
};

export const Route = createFileRoute("/oauth/consent")({
  component: OAuthConsent,
});

function OAuthConsent() {
  const [authorizationId, setAuthorizationId] = useState("");
  const [details, setDetails] = useState<AuthorizationDetails | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadAuthorization() {
      const id = new URLSearchParams(window.location.search).get("authorization_id");
      if (!id || id.length > 512) {
        setError("This authorization request is missing or invalid.");
        return;
      }
      setAuthorizationId(id);

      try {
        if (!getSupabaseConfig()) throw new Error("Misma authentication is not configured.");
        const supabase = getSupabaseClient();
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;

        if (!sessionData.session) {
          const redirect = "/oauth/consent?authorization_id=" + encodeURIComponent(id);
          window.location.replace("/login?redirect=" + encodeURIComponent(redirect));
          return;
        }

        const { data, error: detailsError } =
          await supabase.auth.oauth.getAuthorizationDetails(id);
        if (detailsError || !data) {
          throw detailsError ?? new Error("This authorization request could not be verified.");
        }

        const authorization = data as AuthorizationDetails;
        if (!("authorization_id" in authorization) && authorization.redirect_url) {
          window.location.replace(authorization.redirect_url);
          return;
        }
        if (!active) return;
        setDetails(authorization);
      } catch (cause) {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Could not load the authorization request.");
      }
    }

    void loadAuthorization();
    return () => { active = false; };
  }, []);

  const decide = async (approve: boolean) => {
    if (!authorizationId || busy) return;
    setBusy(true);
    setError("");
    try {
      const supabase = getSupabaseClient();
      if (approve) {
        const clientId = details?.client?.id;
        const mcpResource = import.meta.env.NEXT_PUBLIC_MISMA_MCP_ENDPOINT_URL?.trim();
        if (!clientId) throw new Error("The OAuth client ID could not be verified.");
        if (!mcpResource) throw new Error("Misma MCP endpoint is not configured yet.");
        const { error: registrationError } = await supabase.rpc("misma_allow_mcp_oauth_client", {
          p_client_id: clientId,
          p_resource: mcpResource,
        });
        if (registrationError) throw registrationError;
      }
      const response = approve
        ? await supabase.auth.oauth.approveAuthorization(authorizationId)
        : await supabase.auth.oauth.denyAuthorization(authorizationId);
      if (response.error || !response.data?.redirect_url) {
        throw response.error ?? new Error("Misma could not complete this authorization decision.");
      }
      window.location.replace(response.data.redirect_url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete the authorization.");
      setBusy(false);
    }
  };

  const requestedScopes = (details?.scope ?? "").trim().split(" ").filter(Boolean);
  const scopeDescriptions: Record<string, string> = {
    openid: "Confirm your Misma account identity",
    profile: "Share your basic account profile",
    email: "Share your account email address",
  };

  return (
    <main style={{
      minHeight: "100vh",
      display: "grid",
      placeItems: "center",
      padding: "28px 16px",
      background: "#0D0E11",
      color: "#F5F7FA",
      fontFamily: "Inter, system-ui, sans-serif",
    }}>
      <section style={{
        width: "min(100%, 520px)",
        border: "1px solid rgba(255,255,255,.10)",
        background: "#141519",
        borderRadius: 22,
        padding: "30px 28px",
        boxShadow: "0 24px 80px rgba(0,0,0,.35)",
      }}>
        <a href="/" style={{
          color: "inherit", textDecoration: "none", display: "inline-flex",
          alignItems: "center", gap: 10, fontSize: 18, fontWeight: 700,
        }}>
          <MismaIcon size={28} /> Misma
        </a>
        <p style={{ color: "#10B981", fontSize: 11, letterSpacing: 1.5, fontWeight: 700, marginTop: 34 }}>
          SECURE ACCOUNT CONNECTION
        </p>
        <h1 style={{ fontSize: 27, lineHeight: 1.2, margin: "10px 0 12px" }}>
          Connect an AI app to Misma
        </h1>
        {error ? (
          <div role="alert" style={{
            color: "#FCA5A5", background: "rgba(239,68,68,.10)",
            border: "1px solid rgba(239,68,68,.25)", borderRadius: 12, padding: 14, marginTop: 18,
          }}>
            {error}
          </div>
        ) : !details ? (
          <p aria-live="polite" style={{ color: "#A1A1AA" }}>Checking the connection request…</p>
        ) : (
          <>
            <p style={{ color: "#C4C7CE", lineHeight: 1.65 }}>
              <strong style={{ color: "#FFFFFF" }}>{details.client?.name || "An external AI application"}</strong>
              {" "}is requesting permission to connect to your Misma account.
            </p>
            <div style={{
              border: "1px solid rgba(255,255,255,.09)", borderRadius: 14,
              padding: 16, marginTop: 20,
            }}>
              <strong style={{ fontSize: 13 }}>Requested account permissions</strong>
              <ul style={{ paddingLeft: 19, color: "#C4C7CE", lineHeight: 1.8 }}>
                {(requestedScopes.length ? requestedScopes : ["openid", "profile"]).map((scope) => (
                  <li key={scope}>{scopeDescriptions[scope] || scope}</li>
                ))}
              </ul>
              <p style={{ color: "#A1A1AA", fontSize: 12, lineHeight: 1.6, marginBottom: 0 }}>
                The Misma connector is currently read-only. It can retrieve permitted business profiles,
                approved Core.01 knowledge, and verified products and prices. It cannot create, edit or delete
                your Misma records.
              </p>
            </div>
            <p style={{ color: "#858A94", fontSize: 12, lineHeight: 1.5, marginTop: 16 }}>
              You can disconnect the application by revoking its access in your Misma account or Supabase OAuth settings.
            </p>
            <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void decide(false)}
                style={{
                  flex: 1, padding: "13px 14px", borderRadius: 12,
                  border: "1px solid rgba(255,255,255,.16)", background: "transparent",
                  color: "#F5F7FA", fontWeight: 650, cursor: "pointer",
                }}
              >
                Deny
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void decide(true)}
                style={{
                  flex: 1, padding: "13px 14px", borderRadius: 12,
                  border: "1px solid #10B981", background: "#10B981",
                  color: "#07140F", fontWeight: 750, cursor: "pointer",
                }}
              >
                {busy ? "Processing…" : "Approve connection"}
              </button>
            </div>
          </>
        )}
        <p style={{ color: "#686E78", fontSize: 11, marginTop: 28, textAlign: "center" }}>
          Misma never shares your password with connected AI applications.
        </p>
      </section>
    </main>
  );
}
