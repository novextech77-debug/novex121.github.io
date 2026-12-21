-- Restore authenticated table privileges required by the admin/content workflow.
-- RLS remains the authority: only admins/content managers can insert or update titles.
GRANT INSERT, UPDATE, DELETE ON TABLE public.titles TO authenticated;
