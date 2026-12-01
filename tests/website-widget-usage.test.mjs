import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("website widget captures actual token usage from successful AI responses", async () => {
  const widget = await read("../supabase/functions/misma-widget/index.ts");
  assert.match(widget, /result\.usageMetadata/);
  assert.match(widget, /metadata\.promptTokenCount/);
  assert.match(widget, /usage\.prompt_tokens/);
  assert.match(widget, /usage\.completion_tokens/);
  assert.match(widget, /usage\.tokens/);
  assert.match(widget, /readWidgetTokenUsage\(result, provider\.kind\)/);
  assert.match(widget, /website_widget_usage_events/);
  const usageWriteStart = widget.indexOf("if (tokenUsage) {");
  const usageWriteEnd = widget.indexOf("if (site.core_room_id", usageWriteStart);
  assert.notEqual(usageWriteStart, -1);
  assert.notEqual(usageWriteEnd, -1);
  const usageWrite = widget.slice(usageWriteStart, usageWriteEnd);
  assert.match(usageWrite, /^\s*website_id:\s*site\.id,$/m);
  assert.doesNotMatch(usageWrite, /website_connection_id/);
  assert.match(widget, /conversation_id: conversation\.id/);
  assert.match(widget, /usage_status: tokenUsage\.usageStatus/);
});

test("website widget token usage storage is private and summaries enforce workspace membership", async () => {
  const migration = await read("../supabase/migrations/20261201090000_website_widget_token_usage.sql");
  assert.match(migration, /create table if not exists public\.website_widget_usage_events/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /revoke all on table public\.website_widget_usage_events from public, anon, authenticated/);
  assert.match(migration, /grant insert on table public\.website_widget_usage_events to service_role/);
  assert.match(migration, /get_website_widget_usage_summary/);
  assert.match(migration, /security invoker/);
  assert.match(migration, /member\.workspace_id = website_widget_usage_events\.workspace_id/);
  assert.match(migration, /member\.user_id = \(select auth\.uid\(\)\)/);
  assert.match(migration, /grant execute on function public\.get_website_widget_usage_summary\(uuid, integer\) to authenticated/);
  assert.match(migration, /usage_status in \('reported','partial','unavailable'\)/);
});

test("Website AI usage is available from desktop and mobile Settings without exposing provider names", async () => {
  const config = await read("../src/lib/settings-config.ts");
  const dashboard = await read("../src/routes/dashboard.tsx");
  const mobile = await read("../src/components/settings-mobile.tsx");
  const component = await read("../src/components/website-ai-usage-settings.tsx");
  assert.match(config, /slug: "usage", label: "Website AI usage"/);
  assert.match(config, /"visitor conversations"/);
  assert.match(dashboard, /id="settings-usage"/);
  assert.match(dashboard, /WebsiteAIUsageSettings workspaceId=\{workspace\?\.id \|\| ""\}/);
  assert.match(mobile, /SETTINGS_GROUPS\.filter/);
  assert.match(component, /get_website_widget_usage_summary/);
  assert.match(component, /Usage by website/);
  assert.match(component, /connectedWebsites/);
  assert.match(component, /Daily token usage/);
  assert.match(component, /Last 7 days/);
  assert.match(component, /Last 12 months/);
  assert.match(component, /not retroactively estimated/);
  assert.doesNotMatch(component, /groq|gemini|openrouter|mistral|cohere/i);
});
