alter table public.video_assets
  add column if not exists provider_object_key text,
  add column if not exists file_size_bytes bigint,
  add column if not exists mime_type text;

alter table public.video_assets
  drop constraint if exists video_assets_provider_check;

alter table public.video_assets
  add constraint video_assets_provider_check
  check (provider in ('cloudflare_stream', 'cloudflare_r2'));

alter table public.video_assets
  drop constraint if exists video_assets_file_size_bytes_check;

alter table public.video_assets
  add constraint video_assets_file_size_bytes_check
  check (file_size_bytes is null or file_size_bytes > 0);

create unique index if not exists video_assets_provider_object_key_uidx
  on public.video_assets (provider_object_key)
  where provider_object_key is not null;

comment on column public.video_assets.provider_object_key is
  'Private R2 object key for cloudflare_r2 assets. Never expose as a public URL.';
comment on column public.video_assets.file_size_bytes is
  'Original uploaded media size in bytes.';
comment on column public.video_assets.mime_type is
  'Validated original media MIME type.';
