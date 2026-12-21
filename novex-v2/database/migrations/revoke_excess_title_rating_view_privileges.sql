-- Views should expose only the read access required by the application.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.title_rating_summary FROM anon, authenticated;
