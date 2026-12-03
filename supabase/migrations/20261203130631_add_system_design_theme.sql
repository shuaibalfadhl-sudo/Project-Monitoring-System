-- add_system_design_theme
-- Run the same SQL in the cloud (test) SQL Editor. This file is applied to LIVE when dev is merged into main.
-- Rules: plain SQL only; no BEGIN/COMMIT (each file already runs as one all-or-nothing step);
--        no CREATE INDEX CONCURRENTLY; new tables need their GRANT lines;
--        never edit or rename this file once it is on main (fix with a new file).

ALTER TABLE public.system_details
ADD COLUMN design_theme text NOT NULL DEFAULT 'default'
CHECK (design_theme IN ('default', 'futuristic'));
