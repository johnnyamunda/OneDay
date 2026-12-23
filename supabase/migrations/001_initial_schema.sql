-- OneDay v2 Initial Schema
-- Single-user personal meditation companion for johnnyamunda@gmail.com
-- Timezone convention: all practice_date / date_key columns are Africa/Johannesburg (SAST, UTC+2).

create extension if not exists pgcrypto;

-- Helper trigger for updated_at columns
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

-- 1. Single-row personal settings & Hallow carry-over baseline
create table if not exists public.user_profile_settings (
  id uuid primary key default gen_random_uuid(),
  user_email text not null unique default 'johnnyamunda@gmail.com',
  timezone text not null default 'Africa/Johannesburg',

  -- Default stage durations (minutes) — Stage 3 defaults to 15 / 15
  scripture_min integer not null default 4 check (scripture_min between 1 and 60),
  reflection_min integer not null default 2 check (reflection_min between 1 and 60),
  prayer_min integer not null default 3 check (prayer_min between 1 and 60),
  jesus_prayer_min integer not null default 1 check (jesus_prayer_min between 1 and 15),
  focused_min integer not null default 15 check (focused_min between 1 and 90),
  open_min integer not null default 15 check (open_min between 1 and 90),

  auto_advance boolean not null default false,
  bell_enabled boolean not null default true,
  theme_mode text not null default 'auto' check (theme_mode in ('auto', 'dark', 'light')),

  -- Natural TTS settings
  tts_voice text not null default 'Charon',
  tts_speed numeric(3, 2) not null default 0.95 check (tts_speed between 0.75 and 1.25),

  -- Daily nudge schedule (HH:MM in Africa/Johannesburg)
  midday_nudge_time text not null default '13:00',
  evening_nudge_time text not null default '20:00',

  -- Editable prayers & prompts
  serenity_prayer text not null default E'God, grant me the serenity to accept the things I cannot change,\nthe courage to change the things I can,\nand the wisdom to know the difference.\n\nLiving one day at a time,\nenjoying one moment at a time,\naccepting hardship as a pathway to peace;\ntaking, as Jesus did,\nthis sinful world as it is,\nnot as I would have it;\ntrusting that You will make all things right\nif I surrender to Your will;\nso that I may be reasonably happy in this life\nand supremely happy with You forever in the next.\n\nAmen.',
  personal_prayer text not null default 'A quiet moment to offer personal thanksgivings, petitions, and intentions in stillness.',
  jesus_prayer text not null default 'Lord Jesus Christ, Son of God, have mercy on me, a sinner.',
  universalis_url text not null default 'https://universalis.com/africa.safrica/mass.htm',
  exegesis_prompt text not null default 'You are a thoughtful biblical scholar and spiritual director writing for a personal Christian meditation practice. Provide a clear, accessible exegesis of the provided Scripture passage. Explain the literary and historical context, clarify difficult words, and highlight practical spiritual meaning. Keep readability at Grade 7-9, maintain mainstream Catholic/Christian theological continuity, refer briefly to Church Fathers only if directly helpful, and avoid eccentric or speculative claims. Length: 350-450 words.',

  -- Carry-over baseline from Hallow (merges seamlessly with OneDay logs into one unbroken streak)
  legacy_practices integer not null default 1624 check (legacy_practices >= 0),
  legacy_minutes integer not null default 60000 check (legacy_minutes >= 0),
  legacy_minutes_is_estimate boolean not null default true,
  legacy_streak integer not null default 1624 check (legacy_streak >= 0),
  legacy_last_date date not null default date '2026-10-08',

  -- Active intention quick reference
  last_intention_id text,
  last_intention_text text not null default 'When I notice myself becoming impatient, I will pause, take one conscious breath, and soften my shoulders.',

  -- Private token for Phase 2 Samsung Android widget
  widget_api_token text not null unique default encode(gen_random_bytes(24), 'hex'),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_user_profile_settings_updated_at on public.user_profile_settings;
create trigger trg_user_profile_settings_updated_at
  before update on public.user_profile_settings
  for each row execute function public.set_updated_at();

-- 2. Cloud-synced Implementation Intentions
create table if not exists public.intentions (
  id text primary key,
  text text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  count_well integer not null default 0,
  count_ok integer not null default 0,
  count_poor integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_intentions_sort_order on public.intentions (is_active, sort_order, created_at);

drop trigger if exists trg_intentions_updated_at on public.intentions;
create trigger trg_intentions_updated_at
  before update on public.intentions
  for each row execute function public.set_updated_at();

-- 3. Daily synced Anchor (Pocket Anchor / Ruminatio + Daily Implementation Intention)
create table if not exists public.daily_anchors (
  practice_date date primary key,
  pocket_anchor_text text,
  pocket_anchor_source text,
  daily_intention_id text,
  daily_intention_text text,
  midday_nudge_sent_at timestamptz,
  evening_nudge_sent_at timestamptz,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_daily_anchors_updated_at on public.daily_anchors;
create trigger trg_daily_anchors_updated_at
  before update on public.daily_anchors
  for each row execute function public.set_updated_at();

-- 4. Practice Sessions
create table if not exists public.practice_sessions (
  id text primary key,
  practice_date date not null,
  started_at timestamptz,
  ended_at timestamptz,
  duration_minutes integer not null check (duration_minutes >= 0),
  status text not null default 'completed' check (status in ('completed', 'interrupted', 'backfilled')),
  experience text check (experience in ('Peaceful', 'Fine', 'Struggle')),
  experience_note text,
  selected_intention_text text,
  pocket_anchor_text text,
  created_at timestamptz not null default now()
);

create index if not exists idx_practice_sessions_date on public.practice_sessions (practice_date desc);
create index if not exists idx_practice_sessions_status_date on public.practice_sessions (status, practice_date desc);

-- 5. Scripture Reflection Journal (standalone & in-practice)
create table if not exists public.reflections (
  id text primary key,
  session_id text references public.practice_sessions(id) on delete set null,
  practice_date date not null,
  reading_ref text,
  q1 text not null default '',
  q2 text not null default '',
  q3 text not null default '',
  selected_angle_cue text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reflections_date on public.reflections (practice_date desc);
create index if not exists idx_reflections_session on public.reflections (session_id);

drop trigger if exists trg_reflections_updated_at on public.reflections;
create trigger trg_reflections_updated_at
  before update on public.reflections
  for each row execute function public.set_updated_at();

-- 6. Evening Daily Reviews
create table if not exists public.daily_reviews (
  id text primary key,
  practice_date date not null unique,
  intention_id text,
  intention_text text,
  outcome text not null check (outcome in ('Well', 'OK', 'Poorly')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_daily_reviews_date on public.daily_reviews (practice_date desc);

drop trigger if exists trg_daily_reviews_updated_at on public.daily_reviews;
create trigger trg_daily_reviews_updated_at
  before update on public.daily_reviews
  for each row execute function public.set_updated_at();

-- 7. Daily Readings Cache (Universalis SA + Saint of the Day)
create table if not exists public.daily_readings_cache (
  date_key date primary key,
  liturgical_title text,
  liturgical_meta text,
  readings_json jsonb not null default '[]'::jsonb,
  saint_json jsonb,
  fetched_at timestamptz not null default now()
);

-- 8. AI Exegesis & "Not landing today?" Entry Angles Cache
create table if not exists public.exegesis_cache (
  date_key date not null,
  reading_id text not null,
  reading_title text,
  exegesis_markdown text,
  entry_angles_json jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (date_key, reading_id)
);

drop trigger if exists trg_exegesis_cache_updated_at on public.exegesis_cache;
create trigger trg_exegesis_cache_updated_at
  before update on public.exegesis_cache
  for each row execute function public.set_updated_at();

-- 9. Natural TTS Audio Cache metadata
create table if not exists public.tts_audio_cache (
  cache_key text primary key,
  storage_path text not null,
  mime_type text not null default 'audio/wav',
  voice_name text not null,
  duration_seconds numeric(8, 2),
  created_at timestamptz not null default now()
);

-- 10. Push Subscriptions (Web Push + native Android suppression flag)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  device_label text,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  is_native_android boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_push_subscriptions_updated_at on public.push_subscriptions;
create trigger trg_push_subscriptions_updated_at
  before update on public.push_subscriptions
  for each row execute function public.set_updated_at();

-- ============================================================
-- Row-Level Security: Locked strictly to johnnyamunda@gmail.com
-- ============================================================

alter table public.user_profile_settings enable row level security;
alter table public.intentions enable row level security;
alter table public.daily_anchors enable row level security;
alter table public.practice_sessions enable row level security;
alter table public.reflections enable row level security;
alter table public.daily_reviews enable row level security;
alter table public.daily_readings_cache enable row level security;
alter table public.exegesis_cache enable row level security;
alter table public.tts_audio_cache enable row level security;
alter table public.push_subscriptions enable row level security;

-- Explicit grants for Data API access (paired with strict RLS below)
grant select, insert, update, delete on
  public.user_profile_settings,
  public.intentions,
  public.daily_anchors,
  public.practice_sessions,
  public.reflections,
  public.daily_reviews,
  public.daily_readings_cache,
  public.exegesis_cache,
  public.tts_audio_cache,
  public.push_subscriptions
to authenticated, service_role;

do $$
declare
  tbl text;
  tables text[] := array[
    'user_profile_settings',
    'intentions',
    'daily_anchors',
    'practice_sessions',
    'reflections',
    'daily_reviews',
    'daily_readings_cache',
    'exegesis_cache',
    'tts_audio_cache',
    'push_subscriptions'
  ];
begin
  foreach tbl in array tables loop
    execute format('drop policy if exists "owner_select" on public.%I', tbl);
    execute format('drop policy if exists "owner_insert" on public.%I', tbl);
    execute format('drop policy if exists "owner_update" on public.%I', tbl);
    execute format('drop policy if exists "owner_delete" on public.%I', tbl);

    execute format(
      'create policy "owner_select" on public.%I for select to authenticated using (((select auth.jwt()) ->> ''email'') = ''johnnyamunda@gmail.com'')',
      tbl
    );
    execute format(
      'create policy "owner_insert" on public.%I for insert to authenticated with check (((select auth.jwt()) ->> ''email'') = ''johnnyamunda@gmail.com'')',
      tbl
    );
    execute format(
      'create policy "owner_update" on public.%I for update to authenticated using (((select auth.jwt()) ->> ''email'') = ''johnnyamunda@gmail.com'') with check (((select auth.jwt()) ->> ''email'') = ''johnnyamunda@gmail.com'')',
      tbl
    );
    execute format(
      'create policy "owner_delete" on public.%I for delete to authenticated using (((select auth.jwt()) ->> ''email'') = ''johnnyamunda@gmail.com'')',
      tbl
    );
  end loop;
end $$;

-- Storage bucket for cached natural TTS audio (private; signed URLs or owner JWT)
insert into storage.buckets (id, name, public)
values ('tts-audio', 'tts-audio', false)
on conflict (id) do nothing;

drop policy if exists "tts_owner_select" on storage.objects;
drop policy if exists "tts_owner_insert" on storage.objects;
drop policy if exists "tts_owner_update" on storage.objects;
drop policy if exists "tts_owner_delete" on storage.objects;

create policy "tts_owner_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'tts-audio' and ((select auth.jwt()) ->> 'email') = 'johnnyamunda@gmail.com');

create policy "tts_owner_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'tts-audio' and ((select auth.jwt()) ->> 'email') = 'johnnyamunda@gmail.com');

create policy "tts_owner_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'tts-audio' and ((select auth.jwt()) ->> 'email') = 'johnnyamunda@gmail.com')
  with check (bucket_id = 'tts-audio' and ((select auth.jwt()) ->> 'email') = 'johnnyamunda@gmail.com');

create policy "tts_owner_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'tts-audio' and ((select auth.jwt()) ->> 'email') = 'johnnyamunda@gmail.com');
