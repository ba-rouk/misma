begin;

-- OAuth client IDs allowed to receive tokens for the Misma MCP resource.
-- The table is private to the database owner and the security-definer hook.
create table if not exists public.misma_mcp_oauth_clients (
  client_id text primary key check (length(trim(client_id)) between 1 and 512),
  resource text not null check (resource ~ '^https://[^[:space:]]+/mcp$'),
  label text not null default 'Misma MCP client' check (length(trim(label)) between 1 and 100),
  created_at timestamptz not null default now()
);

alter table public.misma_mcp_oauth_clients enable row level security;
revoke all on table public.misma_mcp_oauth_clients from public, anon, authenticated;

-- Supabase Auth calls this function before issuing access tokens.
-- Only allow-listed OAuth clients receive a resource-bound, read-only claim.
create or replace function public.misma_mcp_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  token_claims jsonb := coalesce(event -> 'claims', '{}'::jsonb);
  oauth_client_id text := token_claims ->> 'client_id';
  mcp_resource text;
begin
  if oauth_client_id is not null then
    select client.resource
      into mcp_resource
      from public.misma_mcp_oauth_clients as client
     where client.client_id = oauth_client_id;
  end if;

  if mcp_resource is not null then
    token_claims := jsonb_set(token_claims, '{resource}', to_jsonb(mcp_resource), true);
    token_claims := jsonb_set(token_claims, '{misma_mcp_read_only}', 'true'::jsonb, true);
  end if;

  return jsonb_build_object('claims', token_claims);
end;
$function$;

revoke all on function public.misma_mcp_access_token_hook(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.misma_mcp_access_token_hook(jsonb) to supabase_auth_admin;

-- Supabase OAuth access tokens contain a client_id claim. Restrictive RLS
-- policies ensure OAuth clients cannot write to any RLS-protected public table.
-- Normal Misma browser sessions do not carry client_id and keep their existing
-- policies. This is a database-level read-only guard in addition to MCP tools.
do $migration$
declare
  target_table text;
  insert_policy text;
  update_policy text;
  delete_policy text;
begin
  for target_table in
    select relation.relname
      from pg_class as relation
      join pg_namespace as namespace on namespace.oid = relation.relnamespace
     where namespace.nspname = 'public'
       and relation.relkind in ('r', 'p')
       and relation.relrowsecurity = true
  loop
    insert_policy := 'misma_oauth_read_only_insert';
    update_policy := 'misma_oauth_read_only_update';
    delete_policy := 'misma_oauth_read_only_delete';

    execute format('drop policy if exists %I on public.%I', insert_policy, target_table);
    execute format('drop policy if exists %I on public.%I', update_policy, target_table);
    execute format('drop policy if exists %I on public.%I', delete_policy, target_table);

    execute format(
      'create policy %I on public.%I as restrictive for insert to authenticated with check ((auth.jwt() ->> %L) is null)',
      insert_policy, target_table, 'client_id'
    );
    execute format(
      'create policy %I on public.%I as restrictive for update to authenticated using ((auth.jwt() ->> %L) is null) with check ((auth.jwt() ->> %L) is null)',
      update_policy, target_table, 'client_id', 'client_id'
    );
    execute format(
      'create policy %I on public.%I as restrictive for delete to authenticated using ((auth.jwt() ->> %L) is null)',
      delete_policy, target_table, 'client_id'
    );
  end loop;
end;
$migration$;

commit;
