-- Novex Stream 2.0: remove table-level powers that bypass RLS.
-- RLS does not protect TRUNCATE, REFERENCES, TRIGGER, or MAINTAIN.
REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
ON ALL TABLES IN SCHEMA public
FROM PUBLIC, anon, authenticated;

-- Content managers and reviewers need to read drafts and in-progress records
-- in Studio. Admin access is also covered by has_novex_team_role().
DROP POLICY IF EXISTS "Content team can view all titles" ON public.titles;
CREATE POLICY "Content team can view all titles"
ON public.titles
FOR SELECT
TO authenticated
USING (private.has_novex_team_role(ARRAY['content_manager'::text, 'reviewer'::text]));

-- Note: this project restricts ALTER DEFAULT PRIVILEGES for the API migration role.
-- Future table migrations must include the same REVOKE statement after CREATE TABLE.
