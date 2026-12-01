import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFile(resolve(root, path), "utf8");

test("workspace bootstrap distinguishes PGRST303 from a genuinely missing workspace", async () => {
  const admin = await read("supabase/functions/misma-workspace-admin/index.ts");
  const chat = await read("supabase/functions/misma-chat/index.ts");

  assert.match(admin, /error\.code === "PGRST303"/);
  assert.match(admin, /Your existing Misma workspace and its data are safe/);
  assert.doesNotMatch(admin, /No Misma workspace is connected to this account/);
  assert.match(chat, /SUPABASE_POSTGREST_CLOCK_SKEW/);
  assert.match(chat, /Your existing Misma workspace and its data are safe/);
});

test("workspace bootstrap automatically recovers an existing owner's workspace before creating one", async () => {
  const admin = await read("supabase/functions/misma-workspace-admin/index.ts");
  const chat = await read("supabase/functions/misma-chat/index.ts");
  const migration = await read("supabase/migrations/20261201130000_ensure_misma_workspace_for_user.sql");

  assert.match(admin, /ensure_misma_workspace_for_user/);
  assert.match(chat, /ensure_misma_workspace_for_user/);
  assert.match(migration, /WHERE workspace\.owner_id = target_user_id/);
  assert.match(migration, /WHERE access\.user_id = target_user_id/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /ON CONFLICT \(workspace_id, user_id\) DO NOTHING/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.ensure_misma_workspace_for_user\(uuid\) TO service_role/);
});
