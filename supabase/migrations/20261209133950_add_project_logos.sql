-- add_project_logos
-- Run the same SQL in the cloud (test) SQL Editor. This file is applied to LIVE when dev is merged into main.
-- Rules: plain SQL only; no BEGIN/COMMIT (each file already runs as one all-or-nothing step);
--        no CREATE INDEX CONCURRENTLY; new tables need their GRANT lines;
--        never edit or rename this file once it is on main (fix with a new file).

alter table public.projects
	add column if not exists logo_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
	'project-logos',
	'project-logos',
	true,
	5242880,
	array['image/png', 'image/jpeg', 'image/webp']::text[]
)
on conflict (id) do update
set public = excluded.public,
		file_size_limit = excluded.file_size_limit,
		allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "project_logos_public_read" on storage.objects;
create policy "project_logos_public_read"
on storage.objects
for select
to anon, authenticated
using (bucket_id = 'project-logos');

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
	and (
		public.is_super_admin()
		or exists (
			select 1
			from public.projects p
			where p.id = ((storage.foldername(name))[1])::uuid
				and (
					p.created_by = auth.uid()
					or exists (
						select 1
						from public.project_members pm
						where pm.project_id = p.id
							and pm.user_id = auth.uid()
							and pm.is_owner = true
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
		)
	)
);
drop policy if exists "project_logos_project_update" on storage.objects;
create policy "project_logos_project_update"
on storage.objects
for update
to authenticated
using (
	bucket_id = 'project-logos'
	and (
		public.is_super_admin()
		or exists (
			select 1
			from public.projects p
			where p.id = ((storage.foldername(name))[1])::uuid
				and (
					p.created_by = auth.uid()
					or exists (
						select 1
						from public.project_members pm
						where pm.project_id = p.id
							and pm.user_id = auth.uid()
							and pm.is_owner = true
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
		)
	)
)
with check (
	bucket_id = 'project-logos'
	and array_length(storage.foldername(name), 1) = 1
	and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
	and name ~* '\.(png|jpe?g|webp)$'
	and (
		public.is_super_admin()
		or exists (
			select 1
			from public.projects p
			where p.id = ((storage.foldername(name))[1])::uuid
				and (
					p.created_by = auth.uid()
					or exists (
						select 1
						from public.project_members pm
						where pm.project_id = p.id
							and pm.user_id = auth.uid()
							and pm.is_owner = true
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
		)
	)
);

drop policy if exists "project_logos_project_delete" on storage.objects;
create policy "project_logos_project_delete"
on storage.objects
for delete
to authenticated
using (
	bucket_id = 'project-logos'
	and (
		public.is_super_admin()
		or exists (
			select 1
			from public.projects p
			where p.id = ((storage.foldername(name))[1])::uuid
				and (
					p.created_by = auth.uid()
					or exists (
						select 1
						from public.project_members pm
						where pm.project_id = p.id
							and pm.user_id = auth.uid()
							and pm.is_owner = true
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
		)
	)
);
-- End project logo storage policies.


