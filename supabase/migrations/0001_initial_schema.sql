-- Novex Stream 2.0 — initial Supabase schema
-- Apply in a new Supabase project via SQL Editor. Never put service-role keys in the website.

create extension if not exists pgcrypto;

create type public.account_role as enum ('viewer', 'creator', 'admin');
create type public.submission_status as enum ('pending', 'in_review', 'approved', 'rejected');
create type public.title_status as enum ('draft', 'published', 'unpublished', 'removed');
create type public.subscription_status as enum ('pending', 'active', 'past_due', 'cancelled', 'expired');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  role public.account_role not null default 'viewer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.creator_submissions (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete restrict,
  title text not null check (char_length(title) between 1 and 180),
  synopsis text not null check (char_length(synopsis) between 1 and 5000),
  content_type text not null check (content_type in ('movie','short_film','documentary','series','animation')),
  release_year int check (release_year between 1888 and 2200),
  genre text[] not null default '{}',
  poster_path text,
  trailer_path text,
  video_path text,
  runtime_minutes int check (runtime_minutes is null or runtime_minutes between 1 and 1000),
  rights_confirmed boolean not null default false,
  status public.submission_status not null default 'pending',
  reviewer_id uuid references public.profiles(id) on delete set null,
  review_notes text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rights_must_be_confirmed check (rights_confirmed = true)
);

create table public.titles (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid unique references public.creator_submissions(id) on delete set null,
  creator_id uuid references public.profiles(id) on delete set null,
  title text not null,
  synopsis text not null,
  content_type text not null,
  release_year int,
  genre text[] not null default '{}',
  poster_path text,
  trailer_path text,
  playback_manifest_path text,
  runtime_minutes int,
  status public.title_status not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  plan_code text not null check (plan_code in ('student_monthly','standard_monthly','premium_monthly')),
  amount_minor bigint not null check (amount_minor >= 0),
  currency char(3) not null default 'ZMW',
  status public.subscription_status not null default 'pending',
  provider text,
  provider_reference text unique,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.creator_ledger (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete restrict,
  title_id uuid references public.titles(id) on delete set null,
  entry_type text not null check (entry_type in ('earning','adjustment','payout')),
  amount_minor bigint not null,
  currency char(3) not null default 'ZMW',
  description text not null,
  external_reference text unique,
  created_at timestamptz not null default now()
);

create index creator_submissions_creator_idx on public.creator_submissions(creator_id, created_at desc);
create index creator_submissions_status_idx on public.creator_submissions(status, submitted_at desc);
create index titles_public_idx on public.titles(status, published_at desc);
create index subscriptions_user_idx on public.subscriptions(user_id, created_at desc);
create index creator_ledger_creator_idx on public.creator_ledger(creator_id, created_at desc);

-- Create a profile for every new authenticated account.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Prevent users from promoting themselves to creator/admin or changing their role.
create or replace function public.protect_profile_role()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.role <> old.role then
    raise exception 'Account roles can only be changed by Novex administrators';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role before update on public.profiles
for each row execute procedure public.protect_profile_role();

create or replace function public.is_novex_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

alter table public.profiles enable row level security;
alter table public.creator_submissions enable row level security;
alter table public.titles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.creator_ledger enable row level security;

create policy "Users can read their own profile"
on public.profiles for select to authenticated
using (id = (select auth.uid()) or public.is_novex_admin());

create policy "Users can update their own basic profile"
on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy "Creators can submit their own work"
on public.creator_submissions for insert to authenticated
with check (creator_id = (select auth.uid()));

create policy "Creators can read their own submissions"
on public.creator_submissions for select to authenticated
using (creator_id = (select auth.uid()) or public.is_novex_admin());

create policy "Admins can review submissions"
on public.creator_submissions for update to authenticated
using (public.is_novex_admin())
with check (public.is_novex_admin());

create policy "Anyone can read published titles"
on public.titles for select
using (status = 'published' or public.is_novex_admin());

create policy "Admins manage titles"
on public.titles for all to authenticated
using (public.is_novex_admin())
with check (public.is_novex_admin());

create policy "Users can read their own subscriptions"
on public.subscriptions for select to authenticated
using (user_id = (select auth.uid()) or public.is_novex_admin());

create policy "Admins manage subscriptions"
on public.subscriptions for all to authenticated
using (public.is_novex_admin())
with check (public.is_novex_admin());

create policy "Creators can read their own ledger"
on public.creator_ledger for select to authenticated
using (creator_id = (select auth.uid()) or public.is_novex_admin());

create policy "Admins manage creator ledger"
on public.creator_ledger for all to authenticated
using (public.is_novex_admin())
with check (public.is_novex_admin());

-- Deliberately no client-side insert/update policies for subscriptions or ledger.
-- Payment webhooks and payout operations must use a trusted server-side function.
-- Video files must live in private object storage; issue short-lived playback URLs
-- only after entitlement checks. Do not store public raw movie URLs in titles.
