import { useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "../lib/supabase";

type UsageWebsite = {
  id: string;
  name: string;
  domain: string;
  requests: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  unreported_requests: number;
  last_used_at: string | null;
};

type UsageDay = {
  date: string;
  requests: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
};

type UsageSummary = {
  period_days: number;
  from: string;
  to: string;
  totals: {
    requests: number;
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
    unreported_requests: number;
  };
  websites: UsageWebsite[];
  daily: UsageDay[];
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function asNumber(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function parseUsageSummary(value: unknown): UsageSummary {
  const root = asRecord(value);
  const totals = asRecord(root.totals);
  const websites = Array.isArray(root.websites) ? root.websites : [];
  const daily = Array.isArray(root.daily) ? root.daily : [];
  return {
    period_days: asNumber(root.period_days),
    from: String(root.from || ""),
    to: String(root.to || ""),
    totals: {
      requests: asNumber(totals.requests),
      input_tokens: asNumber(totals.input_tokens),
      output_tokens: asNumber(totals.output_tokens),
      total_tokens: asNumber(totals.total_tokens),
      unreported_requests: asNumber(totals.unreported_requests),
    },
    websites: websites.map((item): UsageWebsite => {
      const row = asRecord(item);
      return {
        id: String(row.id || ""),
        name: String(row.name || row.domain || "Connected website"),
        domain: String(row.domain || ""),
        requests: asNumber(row.requests),
        input_tokens: asNumber(row.input_tokens),
        output_tokens: asNumber(row.output_tokens),
        total_tokens: asNumber(row.total_tokens),
        unreported_requests: asNumber(row.unreported_requests),
        last_used_at: row.last_used_at ? String(row.last_used_at) : null,
      };
    }),
    daily: daily.map((item): UsageDay => {
      const row = asRecord(item);
      return {
        date: String(row.date || ""),
        requests: asNumber(row.requests),
        input_tokens: asNumber(row.input_tokens),
        output_tokens: asNumber(row.output_tokens),
        total_tokens: asNumber(row.total_tokens),
      };
    }),
  };
}

function formatTokens(value: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value);
}

function formatDay(value: string): string {
  const date = new Date(value + "T12:00:00");
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function WebsiteAIUsageSettings({
  workspaceId,
  active,
  connectedWebsites,
}: {
  workspaceId: string;
  active: boolean;
  connectedWebsites: Array<{ id: string; name?: string | null; domain?: string | null }>;
}) {
  const [periodDays, setPeriodDays] = useState(30);
  const [summary, setSummary] = useState<UsageSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    if (!active || !workspaceId) return;
    let current = true;
    setLoading(true);
    setError("");
    void getSupabaseClient()
      .rpc("get_website_widget_usage_summary", {
        p_workspace_id: workspaceId,
        p_days: periodDays,
      })
      .then(({ data, error: queryError }) => {
        if (!current) return;
        if (queryError) throw new Error(queryError.message || "Could not load website usage.");
        if (!data) throw new Error("The usage summary was empty.");
        const parsed = parseUsageSummary(data);
        const usageByWebsite = new Map(parsed.websites.map((site) => [site.id, site]));
        const connected = connectedWebsites.map((website): UsageWebsite => usageByWebsite.get(String(website.id)) || ({
          id: String(website.id),
          name: website.name || website.domain || "Connected website",
          domain: website.domain || "",
          requests: 0,
          input_tokens: 0,
          output_tokens: 0,
          total_tokens: 0,
          unreported_requests: 0,
          last_used_at: null,
        }));
        const activeIds = new Set(connected.map((website) => website.id));
        const removed = parsed.websites.filter((website) => !activeIds.has(website.id));
        setSummary({
          ...parsed,
          websites: [...connected, ...removed].sort((left, right) => right.total_tokens - left.total_tokens),
        });
      })
      .catch((cause: unknown) => {
        if (!current) return;
        setError(cause instanceof Error ? cause.message : "Could not load website usage.");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => { current = false; };
  }, [active, workspaceId, periodDays, refreshVersion, connectedWebsites]);

  const maxWebsiteTokens = useMemo(
    () => Math.max(1, ...(summary?.websites.map((site) => site.total_tokens) || [])),
    [summary],
  );
  const maxDailyTokens = useMemo(
    () => Math.max(1, ...(summary?.daily.map((day) => day.total_tokens) || [])),
    [summary],
  );

  if (!workspaceId) {
    return <p className="misma-website-usage-state">Choose a workspace to view website AI usage.</p>;
  }

  return (
    <div className="misma-website-usage">
      <div className="misma-website-usage-toolbar">
        <label>
          Reporting period
          <select value={periodDays} onChange={(event) => setPeriodDays(Number(event.target.value))}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={365}>Last 12 months</option>
          </select>
        </label>
        <button type="button" className="misma-website-usage-refresh" onClick={() => setRefreshVersion((value) => value + 1)} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh usage"}
        </button>
      </div>

      {error && <p className="misma-website-usage-state misma-website-usage-error" role="alert">{error}</p>}
      {loading && !summary && <p className="misma-website-usage-state" role="status">Loading website usage…</p>}

      {summary && (
        <>
          <div className="misma-website-usage-metrics" aria-live="polite">
            <div className="misma-website-usage-metric"><span>Total tokens</span><strong>{formatTokens(summary.totals.total_tokens)}</strong></div>
            <div className="misma-website-usage-metric"><span>AI replies</span><strong>{formatTokens(summary.totals.requests)}</strong></div>
            <div className="misma-website-usage-metric"><span>Input tokens</span><strong>{formatTokens(summary.totals.input_tokens)}</strong></div>
            <div className="misma-website-usage-metric"><span>Output tokens</span><strong>{formatTokens(summary.totals.output_tokens)}</strong></div>
          </div>

          <section className="misma-website-usage-panel" aria-labelledby="misma-website-usage-sites-title">
            <h4 id="misma-website-usage-sites-title">Usage by website</h4>
            {!summary.websites.length ? (
              <p className="misma-website-usage-empty">No websites are connected to this workspace yet.</p>
            ) : summary.websites.every((site) => site.requests === 0) ? (
              <p className="misma-website-usage-empty">No website widget replies have been recorded in this period. Usage will appear here as visitors chat with your websites.</p>
            ) : summary.websites.map((site) => (
              <article className="misma-website-usage-site" key={site.id}>
                <div className="misma-website-usage-site-heading">
                  <div><strong>{site.name}</strong><small>{site.domain}</small></div>
                  <span className="misma-website-usage-site-total">{formatTokens(site.total_tokens)} tokens</span>
                </div>
                <div className="misma-website-usage-progress" role="img" aria-label={formatTokens(site.total_tokens) + " tokens used"}>
                  <span style={{ width: (site.total_tokens / maxWebsiteTokens * 100) + "%" }} />
                </div>
                <div className="misma-website-usage-site-meta">
                  <span>{formatTokens(site.requests)} AI replies</span>
                  <span>{formatTokens(site.input_tokens)} input</span>
                  <span>{formatTokens(site.output_tokens)} output</span>
                  {site.last_used_at && <span>Last reply {new Date(site.last_used_at).toLocaleDateString()}</span>}
                </div>
              </article>
            ))}
          </section>

          <section className="misma-website-usage-panel" aria-labelledby="misma-website-usage-daily-title">
            <h4 id="misma-website-usage-daily-title">Daily token usage</h4>
            {!summary.daily.some((day) => day.total_tokens > 0) ? (
              <p className="misma-website-usage-empty">Daily usage will appear after your website visitors receive AI replies.</p>
            ) : (
              <div className="misma-website-usage-daily" role="img" aria-label="Daily AI token usage chart">
                {summary.daily.map((day) => (
                  <div className="misma-website-usage-day" key={day.date} title={day.date + ": " + formatTokens(day.total_tokens) + " tokens"}>
                    <div className="misma-website-usage-day-bar"><span style={{ height: (day.total_tokens / maxDailyTokens * 100) + "%" }} /></div>
                    <small>{formatDay(day.date)}</small>
                  </div>
                ))}
              </div>
            )}
          </section>

          {summary.totals.unreported_requests > 0 && (
            <p className="misma-website-usage-note">
              {formatTokens(summary.totals.unreported_requests)} replies did not include complete token counts from the AI response. They are counted as replies but are not assigned estimated tokens.
            </p>
          )}
        </>
      )}

      <p className="misma-website-usage-note">
        Usage is recorded from website-widget AI replies after this feature is enabled. Earlier conversations are not retroactively estimated. Website scanning and the Misma dashboard chat are tracked separately from this website-widget total.
      </p>
    </div>
  );
}
