-- Preserve the multipart chunk size selected when an upload is initialized.
-- Existing rows remain NULL and are interpreted as the legacy 50 MB size by the media Worker.
alter table public.video_assets
  add column if not exists upload_part_size_bytes bigint;

comment on column public.video_assets.upload_part_size_bytes is
  'Multipart chunk size fixed at upload initialization so in-flight uploads remain compatible with later defaults.';
