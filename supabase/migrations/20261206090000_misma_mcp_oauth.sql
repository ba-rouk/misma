begin;

-- OAuth client IDs explicitly approved to access the Misma MCP resource.
-- Only the Custom Access Token Hook can read this table.
create table if not exists public.misma_mcp_oauth_clients (
  client_id text primary key
    check (length(trim(client_id)) between 1 and 512),
  resource text not null
    check (resource ~ '^https://[^[:space:]]+/mcp$'),
  label text not null default 'Misma MCP client'
    check (length(trim(label)) between 1 and 100),
  created_at timestamptz not null default now()
);

alter table public.misma_mcp_oauth_clients enable row level security;
revoke all on table public.misma_mcp_oauth_clients
  from public, anon, authenticated;

-- OAuth access-token hook: bind an allow-listed client to one exact resource.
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

    -- Supabase normally issues aud="authenticated". Preserve that audience
    -- and add the exact MCP resource required by OAuth resource indicators.
    token_claims := jsonb_set(
      token_claims,
      '{aud}',
      case
        when jsonb_typeof(token_claims -> 'aud') = 'array' then
          case
            when exists (
              select 1
                from jsonb_array_elements_text(token_claims -> 'aud') as audience(value)
               where audience.value = mcp_resource
            )
              then token_claims -> 'aud'
            else (token_claims -> 'aud') || jsonb_build_array(to_jsonb(mcp_resource))
          end
        else jsonb_build_array(
          coalesce(token_claims -> 'aud', to_jsonb('authenticated'::text)),
          to_jsonb(mcp_resource)
        )
      end,
      true
    );
  end if;

  return jsonb_build_object('claims', token_claims);
end;
$function$;

revoke all on function public.misma_mcp_access_token_hook(jsonb)
  from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.misma_mcp_access_token_hook(jsonb)
  to supabase_auth_admin;

-- Called by the signed-in consent UI only after the user presses Approve.
-- The actual authorization decision is still finalized by Supabase Auth.
create or replace function public.misma_allow_mcp_oauth_client(
  p_client_id text,
  p_resource text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_client_id is null
     or length(trim(p_client_id)) < 1
     or length(trim(p_client_id)) > 512 then
    raise exception 'Invalid OAuth client ID' using errcode = '22023';
  end if;

  if p_resource is null
     or p_resource !~ '^https://[^[:space:]]+/mcp$' then
    raise exception 'Invalid MCP resource URL' using errcode = '22023';
  end if;

  insert into public.misma_mcp_oauth_clients (client_id, resource, label)
  values (trim(p_client_id), p_resource, 'User-approved Misma MCP client')
  on conflict (client_id) do update
    set resource = excluded.resource,
        label = excluded.label;
end;
$function$;

revoke all on function public.misma_allow_mcp_oauth_client(text, text)
  from public, anon;
grant execute on function public.misma_allow_mcp_oauth_client(text, text)
  to authenticated;

-- Only tokens with the custom claim issued for an explicitly approved Misma
-- MCP client are read-only. Other OAuth clients and browser sessions are not
-- changed by these restrictive policies.
do $migration$
declare
  target_table text;
begin
  for target_table in
    select relation.relname
      from pg_class as relation
      join pg_namespace as namespace on namespace.oid = relation.relnamespace
     where namespace.nspname = 'public'
       and relation.relkind in ('r', 'p')
       and relation.relrowsecurity = true
  loop
    execute format(
      'drop policy if exists %I on public.%I',
      'misma_mcp_read_only_insert', target_table
    );
    execute format(
      'drop policy if exists %I on public.%I',
      'misma_mcp_read_only_update', target_table
    );
    execute format(
      'drop policy if exists %I on public.%I',
      'misma_mcp_read_only_delete', target_table
    );

    execute format(
      'create policy %I on public.%I as restrictive for insert to authenticated
       with check ((auth.jwt() ->> %L) is distinct from %L)',
      'misma_mcp_read_only_insert', target_table,
      'misma_mcp_read_only', 'true'
    );
    execute format(
      'create policy %I on public.%I as restrictive for update to authenticated
       using ((auth.jwt() ->> %L) is distinct from %L)
       with check ((auth.jwt() ->> %L) is distinct from %L)',
      'misma_mcp_read_only_update', target_table,
      'misma_mcp_read_only', 'true',
      'misma_mcp_read_only', 'true'
    );
    execute format(
      'create policy %I on public.%I as restrictive for delete to authenticated
       using ((auth.jwt() ->> %L) is distinct from %L)',
      'misma_mcp_read_only_delete', target_table,
      'misma_mcp_read_only', 'true'
    );
  end loop;
end;
$migration$;

commit;
