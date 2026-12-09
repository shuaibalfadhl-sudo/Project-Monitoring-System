-- allow_project_owners_to_upload_logos
-- Run the same SQL in the cloud (test) SQL Editor. This file is applied to LIVE when dev is merged into main.
-- Rules: plain SQL only; no BEGIN/COMMIT (each file already runs as one all-or-nothing step);
--        no CREATE INDEX CONCURRENTLY; new tables need their GRANT lines;
--        never edit or rename this file once it is on main (fix with a new file).

create or replace function public.can_manage_project_logo(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = p_project_id
      and (
        p.created_by = auth.uid()
        or exists (
          select 1
          from public.project_members pm
          where pm.project_id = p.id
            and pm.user_id = auth.uid()
            and pm.is_owner = true
        )
        or exists (
          select 1
          from public.profiles pr
          where pr.id = auth.uid()
            and pr.role = 'super_admin'
        )
        or (
          exists (
            select 1
            from public.profiles pr
            where pr.id = auth.uid()
              and pr.role = 'project_manager'
          )
          and exists (
            select 1
            from public.project_members pm
            where pm.project_id = p.id
              and pm.user_id = auth.uid()
          )
        )
      )
  );
$$;

revoke execute on function public.can_manage_project_logo(uuid) from public, anon;
grant execute on function public.can_manage_project_logo(uuid) to authenticated;

drop policy if exists "project_logos_project_insert" on storage.objects;
create policy "project_logos_project_insert"
on storage.objects
for insert
to authenticated
with check (
	bucket_id = 'project-logos'
	and array_length(storage.foldername(name), 1) = 1
	and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
	and name ~* '\.(png|jpe?g|webp)$'
	and public.can_manage_project_logo(((storage.foldername(name))[1])::uuid)
);

drop policy if exists "project_logos_project_update" on storage.objects;
create policy "project_logos_project_update"
on storage.objects
for update
to authenticated
using (
	bucket_id = 'project-logos'
	and public.can_manage_project_logo(((storage.foldername(name))[1])::uuid)
)
with check (
	bucket_id = 'project-logos'
	and array_length(storage.foldername(name), 1) = 1
	and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
	and name ~* '\.(png|jpe?g|webp)$'
	and public.can_manage_project_logo(((storage.foldername(name))[1])::uuid)
);

drop policy if exists "project_logos_project_delete" on storage.objects;
create policy "project_logos_project_delete"
on storage.objects
for delete
to authenticated
using (
	bucket_id = 'project-logos'
	and public.can_manage_project_logo(((storage.foldername(name))[1])::uuid)
);

