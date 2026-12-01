-- Automatically recover an account's existing workspace membership.
-- Create a default workspace only when the authenticated account truly has
-- neither a membership, a support-access assignment, nor an owned workspace.
CREATE OR REPLACE FUNCTION public.ensure_misma_workspace_for_user(target_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  caller_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  resolved_workspace_id uuid;
BEGIN
  IF caller_role <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required';
  END IF;

  IF target_user_id IS NULL THEN
    RAISE EXCEPTION 'Target user is required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(target_user_id::text, 0));

  SELECT member.workspace_id
  INTO resolved_workspace_id
  FROM public.workspace_members AS member
  WHERE member.user_id = target_user_id
  ORDER BY member.created_at ASC
  LIMIT 1;

  IF resolved_workspace_id IS NOT NULL THEN
    RETURN resolved_workspace_id;
  END IF;

  -- A support account may have its membership row interrupted separately
  -- from its restricted workspace access record. Restore it as a member.
  SELECT access.workspace_id
  INTO resolved_workspace_id
  FROM public.workspace_staff_access AS access
  WHERE access.user_id = target_user_id
  LIMIT 1;

  IF resolved_workspace_id IS NOT NULL THEN
    INSERT INTO public.workspace_members (workspace_id, user_id, role)
    VALUES (resolved_workspace_id, target_user_id, 'member')
    ON CONFLICT (workspace_id, user_id) DO NOTHING;
    RETURN resolved_workspace_id;
  END IF;

  -- Restore the owner's already-existing workspace before creating anything.
  SELECT workspace.id
  INTO resolved_workspace_id
  FROM public.workspaces AS workspace
  WHERE workspace.owner_id = target_user_id
  ORDER BY workspace.created_at ASC
  LIMIT 1;

  IF resolved_workspace_id IS NOT NULL THEN
    INSERT INTO public.workspace_members (workspace_id, user_id, role)
    VALUES (resolved_workspace_id, target_user_id, 'owner')
    ON CONFLICT (workspace_id, user_id) DO NOTHING;
    RETURN resolved_workspace_id;
  END IF;

  INSERT INTO public.workspaces (owner_id)
  VALUES (target_user_id)
  RETURNING id INTO resolved_workspace_id;

  INSERT INTO public.workspace_members (workspace_id, user_id, role)
  VALUES (resolved_workspace_id, target_user_id, 'owner')
  ON CONFLICT (workspace_id, user_id) DO NOTHING;

  RETURN resolved_workspace_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.ensure_misma_workspace_for_user(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ensure_misma_workspace_for_user(uuid) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_misma_workspace_for_user(uuid) TO service_role;
