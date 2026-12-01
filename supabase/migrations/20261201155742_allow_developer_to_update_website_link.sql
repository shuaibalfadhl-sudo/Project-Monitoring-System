-- allow_developer_to_update_website_link
-- Run the same SQL in the cloud (test) SQL Editor. This file is applied to LIVE when dev is merged into main.
-- Rules: plain SQL only; no BEGIN/COMMIT (each file already runs as one all-or-nothing step);
--        no CREATE INDEX CONCURRENTLY; new tables need their GRANT lines;
--        never edit or rename this file once it is on main (fix with a new file).

CREATE OR REPLACE FUNCTION private.enforce_developer_module_update_scope()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF private.current_profile_role() = 'developer'
     AND OLD.assigned_developer_id = (SELECT auth.uid()) THEN
    IF (to_jsonb(NEW) - ARRAY['status', 'developer_feedback', 'website_link'])
       IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status', 'developer_feedback', 'website_link']) THEN
      RAISE EXCEPTION 'Developers may only update the status, website link, and PM review feedback of modules assigned to them'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.status IS DISTINCT FROM 'development'
       AND NEW.status IS DISTINCT FROM 'pm_review'
       AND NEW.status IS DISTINCT FROM 'revision'
       AND NEW.status IS DISTINCT FROM 'revising'
       AND NEW.status IS DISTINCT FROM 'developing' THEN
      RAISE EXCEPTION 'Developers may set module status only to development, pm_review, revision, revising, or developing'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.developer_feedback IS DISTINCT FROM OLD.developer_feedback
       AND (OLD.status IS NOT DISTINCT FROM 'pm_review'
            OR NEW.status IS DISTINCT FROM 'pm_review') THEN
      RAISE EXCEPTION 'Developers may change feedback only when sending a module to PM review'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.website_link IS DISTINCT FROM OLD.website_link
       AND COALESCE(OLD.status, '') NOT IN ('development', 'developing', 'revision', 'revising') THEN
      RAISE EXCEPTION 'Developers may change website_link only while the module is in development or revision'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF private.current_profile_role() = 'devops' THEN
    IF (to_jsonb(NEW) - ARRAY['status', 'deployed_date', 'updated_at', 'website_link'])
       IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status', 'deployed_date', 'updated_at', 'website_link']) THEN
      RAISE EXCEPTION 'Devops may only update module status, deployed_date, and website_link'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.status IS DISTINCT FROM 'development'
       AND NEW.status IS DISTINCT FROM 'revising'
       AND NEW.status IS DISTINCT FROM 'pm_review'
       AND NEW.status IS DISTINCT FROM 'qa_approved'
       AND NEW.status IS DISTINCT FROM 'deployment'
       AND NEW.status IS DISTINCT FROM 'deployed'
       AND NEW.status IS DISTINCT FROM 'developing' THEN
      RAISE EXCEPTION 'Devops may set module status only to development, revising, pm_review, qa_approved, deployment, deployed, or developing'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.website_link IS DISTINCT FROM OLD.website_link
       AND (OLD.assigned_developer_id IS DISTINCT FROM (SELECT auth.uid())
            OR COALESCE(OLD.status, '') NOT IN ('development', 'developing', 'revision', 'revising')) THEN
      RAISE EXCEPTION 'Devops may change website_link only for assigned modules in development or revision'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

