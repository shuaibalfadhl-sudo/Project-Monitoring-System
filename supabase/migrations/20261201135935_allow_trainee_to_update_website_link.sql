-- allow_trainee_to_update_website_link
-- Run the same SQL in the cloud (test) SQL Editor. This file is applied to LIVE when dev is merged into main.
-- Rules: plain SQL only; no BEGIN/COMMIT (each file already runs as one all-or-nothing step);
--        no CREATE INDEX CONCURRENTLY; new tables need their GRANT lines;
--        never edit or rename this file once it is on main (fix with a new file).

create or replace function public.enforce_trainee_module_update_scope()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_role text;
begin
  select role into actor_role from public.profiles where id = actor;

  if actor_role is distinct from 'trainee' then
    return new;
  end if;

  if old.status in ('for_qa', 'auditing', 'trainee_approve')
     and old.assigned_auditor = actor then
    if to_jsonb(new) - array['status', 'qa_result_document_url', 'updated_at']
       is distinct from to_jsonb(old) - array['status', 'qa_result_document_url', 'updated_at'] then
      raise exception 'Assigned trainee auditors may only update module status and QA result document.';
    end if;

    if new.status not in ('trainee_approve', 'for revision', 'for_revision') then
      raise exception 'Assigned trainee auditors may only mark Trainee Approve or Needs Revision.';
    end if;
  elsif old.assigned_developer_id = actor then
    if to_jsonb(new) - array['status', 'website_link', 'updated_at']
       is distinct from to_jsonb(old) - array['status', 'website_link', 'updated_at'] then
      raise exception 'Assigned trainee developers may only update module status and website link.';
    end if;

    if new.status not in ('development', 'developing', 'revision', 'revising', 'pm_review') then
      raise exception 'Assigned trainee developers may only use developer workflow statuses.';
    end if;
  elsif old.assigned_auditor = actor then
    if to_jsonb(new) - array['status', 'qa_result_document_url', 'updated_at']
       is distinct from to_jsonb(old) - array['status', 'qa_result_document_url', 'updated_at'] then
      raise exception 'Assigned trainee auditors may only update module status and QA result document.';
    end if;

    if new.status not in ('trainee_approve', 'for revision', 'for_revision') then
      raise exception 'Assigned trainee auditors may only mark Trainee Approve or Needs Revision.';
    end if;
  else
    raise exception 'Trainees may only update modules assigned to them.';
  end if;

  return new;
end;
$$;

