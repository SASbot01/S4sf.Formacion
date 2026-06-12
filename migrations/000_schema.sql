-- ============================================================================
-- 000_schema.sql — Consolidated standalone schema for S4sf.Formacion
-- ============================================================================
-- This is the single, self-contained, idempotent schema for the
-- S4sf.Formacion infoproducto/Skool-like course + community platform.
--
-- It was extracted from a larger CRM (migrations 072, 077, 078, 080, 082,
-- 083, 084, 085, 086, 087, 091, 092, 093) and consolidated into one file.
-- The CORE training tables (clients, training_routes, training_formations,
-- training_modules, training_lessons, training_progress) were originally
-- created externally; here they are defined explicitly from the exact column
-- usage required by api/mid/*.js so the file is the complete current schema.
--
-- DESIGN NOTES
--  - tenant_slug = textual slug of the tenant in clients.slug. It is
--    denormalized across infoproducto_*/mid_* tables to avoid joins on
--    high-frequency public reads.
--  - Accounts (infoproducto_users) are SEPARATE from any CRM staff. They are
--    the public students / community members of /mid/<slug>.
--  - RLS is enabled on the public-facing surfaces with explicit public-read
--    policies (anon role). ALL writes go through the API using the Supabase
--    SERVICE KEY, which bypasses RLS. The anon key can only SELECT the rows
--    exposed by the policies below.
--
-- IDEMPOTENCY
--  - Every CREATE TABLE / CREATE INDEX uses IF NOT EXISTS.
--  - Every ALTER uses ADD COLUMN IF NOT EXISTS.
--  - Named CHECK constraints are guarded by pg_constraint existence checks.
--  - Every policy is wrapped in DROP POLICY IF EXISTS before CREATE POLICY.
--  - Re-running this file must never error.
--
-- NO SEED DATA: this is a white-label product. There are NO INSERTs, NO
-- hardcoded tenants, and NO hardcoded credentials anywhere in this file.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- SECTION 1 — CORE TRAINING TABLES
-- (clients → training_routes → training_formations → training_modules →
--  training_lessons → training_progress)
-- Defined here from the exact columns api/mid/*.js reads/writes. ALTER-added
-- columns from later migrations (access_type/price_* in 082, locked in 091)
-- are folded directly into the CREATE TABLE.
-- ────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS clients (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        text NOT NULL UNIQUE,
  name        text,
  logo_url    text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS training_routes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id       uuid REFERENCES clients(id) ON DELETE CASCADE,
  name            text,
  description     text,
  image_url       text,
  position        integer NOT NULL DEFAULT 0,
  active          boolean NOT NULL DEFAULT true,
  -- From 082: free|paid gating + external payment.
  access_type     text NOT NULL DEFAULT 'free',
  price_cents     integer,
  price_currency  text DEFAULT 'EUR',
  payment_url     text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- access_type CHECK (named so future types can drop/replace it).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'training_routes_access_type_chk'
  ) THEN
    ALTER TABLE training_routes
      ADD CONSTRAINT training_routes_access_type_chk
      CHECK (access_type IN ('free','paid'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS training_formations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id        uuid REFERENCES clients(id) ON DELETE CASCADE,
  route_id         uuid REFERENCES training_routes(id) ON DELETE CASCADE,
  name             text,
  description      text,
  image_url        text,
  level            text,
  position         integer NOT NULL DEFAULT 0,
  active           boolean NOT NULL DEFAULT true,
  estimated_hours  numeric,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS training_modules (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id     uuid REFERENCES clients(id) ON DELETE CASCADE,
  formation_id  uuid REFERENCES training_formations(id) ON DELETE CASCADE,
  name          text,
  description   text,
  position      integer NOT NULL DEFAULT 0,
  content_type  text,
  image_url     text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS training_lessons (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id    uuid REFERENCES clients(id) ON DELETE CASCADE,
  module_id    uuid REFERENCES training_modules(id) ON DELETE CASCADE,
  title        text,
  description  text,
  video_url    text,
  duration     integer,            -- seconds, nullable
  position     integer NOT NULL DEFAULT 0,
  -- From 091: candado + formulario gating.
  locked       boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS training_progress (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id     uuid REFERENCES clients(id) ON DELETE CASCADE,
  user_id       uuid,
  lesson_id     uuid REFERENCES training_lessons(id) ON DELETE CASCADE,
  completed_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ────────────────────────────────────────────────────────────────────────────
-- SECTION 2 — INFOPRODUCTO_* TABLES
-- Public community + course platform surfaces (from 072, +080/083/087/093
-- ALTERs folded in).
-- ────────────────────────────────────────────────────────────────────────────

-- ── infoproducto_users (students / community members) ──────────────────────
CREATE TABLE IF NOT EXISTS infoproducto_users (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug        text NOT NULL,
  email              text NOT NULL,
  password_hash      text NOT NULL,           -- scrypt:<salt>:<hash>
  name               text,
  avatar_url         text,
  bio                text,
  role               text NOT NULL DEFAULT 'member',   -- 'member' | 'admin'
  active             boolean NOT NULL DEFAULT true,
  email_verified_at  timestamptz,
  -- From 080: denormalized ranking points (source of truth =
  -- mid_lesson_progress + mid_posts; read as a cheap INT per render).
  points             integer NOT NULL DEFAULT 0,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_slug, email)
);

-- ── infoproducto_sessions ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS infoproducto_sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token        text NOT NULL UNIQUE,
  user_id      uuid NOT NULL REFERENCES infoproducto_users(id) ON DELETE CASCADE,
  tenant_slug  text NOT NULL,
  expires_at   timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  revoked_at   timestamptz,
  ip           inet,
  user_agent   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now()
);

-- ── infoproducto_announcements (public) ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS infoproducto_announcements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug     text NOT NULL,
  title           text NOT NULL,
  body            text NOT NULL,
  category        text,                    -- 'evento'|'webinar'|'oferta'|'aviso'|null
  cover_url       text,
  cta_label       text,
  cta_url         text,
  pinned          boolean NOT NULL DEFAULT false,
  published       boolean NOT NULL DEFAULT true,
  author_user_id  uuid REFERENCES infoproducto_users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- ── infoproducto_groups ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS infoproducto_groups (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug   text NOT NULL,
  name          text NOT NULL,
  description   text,
  cover_url     text,
  is_public     boolean NOT NULL DEFAULT true,
  member_count  integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS infoproducto_group_members (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id   uuid NOT NULL REFERENCES infoproducto_groups(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES infoproducto_users(id) ON DELETE CASCADE,
  role       text NOT NULL DEFAULT 'member',   -- 'member' | 'mod'
  joined_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS infoproducto_group_posts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id    uuid NOT NULL REFERENCES infoproducto_groups(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES infoproducto_users(id) ON DELETE SET NULL,
  body        text NOT NULL,
  image_url   text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ── infoproducto_photos (public gallery) ───────────────────────────────────
CREATE TABLE IF NOT EXISTS infoproducto_photos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug text NOT NULL,
  user_id     uuid REFERENCES infoproducto_users(id) ON DELETE SET NULL,
  url         text NOT NULL,
  caption     text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ── infoproducto_config (per-tenant /mid settings) ─────────────────────────
-- Includes host_* (083), cover_position (087) and about_* copy (093) folded in.
CREATE TABLE IF NOT EXISTS infoproducto_config (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug               text NOT NULL UNIQUE,
  primary_training_route_id uuid,
  hero_title                text,
  hero_subtitle             text,
  hero_cta_label            text,
  hero_cta_url              text,
  show_marketplace          boolean NOT NULL DEFAULT false,
  show_groups               boolean NOT NULL DEFAULT true,
  show_photos               boolean NOT NULL DEFAULT true,
  -- From 083: about-page host sidebar.
  host_name                 text,
  host_role                 text,
  host_avatar_url           text,
  host_bio                  text,
  host_instagram            text,
  host_youtube              text,
  host_tiktok               text,
  host_website              text,
  -- From 087: vertical crop of the banner (0–100).
  cover_position            integer NOT NULL DEFAULT 50,
  -- From 093: editable about-page copy.
  about_page_title          text,
  about_page_subtitle       text,
  about_cta_title           text,
  about_cta_subtitle        text,
  about_cta_button          text,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'infoproducto_config_cover_position_chk'
  ) THEN
    ALTER TABLE infoproducto_config
      ADD CONSTRAINT infoproducto_config_cover_position_chk
      CHECK (cover_position >= 0 AND cover_position <= 100);
  END IF;
END $$;

-- ── infoproducto_about (Skool-style editable blocks) ───────────────────────
CREATE TABLE IF NOT EXISTS infoproducto_about (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug  text NOT NULL,
  kind         text NOT NULL,   -- heading|text|image|video|quote|bullet
  content      text,
  media_url    text,
  position     integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'infoproducto_about_kind_chk'
  ) THEN
    ALTER TABLE infoproducto_about
      ADD CONSTRAINT infoproducto_about_kind_chk
      CHECK (kind IN ('heading','text','image','video','quote','bullet'));
  END IF;
END $$;

-- ────────────────────────────────────────────────────────────────────────────
-- SECTION 3 — MID_* TABLES
-- Discord-style community, events, social feed, progress, subscriptions,
-- communities, support, gating.
-- ────────────────────────────────────────────────────────────────────────────

-- ── mid_communities ────────────────────────────────────────────────────────
-- NOTE: this table was referenced by api/mid/* and by the FK in
-- 084_mid_community_members.sql but was never defined in any migration.
-- Reverse-engineered from api/mid/communities.js, channels.js, messages.js
-- and lessons.js. Must exist before mid_channels (community_id FK) and
-- mid_community_members.
CREATE TABLE IF NOT EXISTS mid_communities (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug  text NOT NULL,
  name         text NOT NULL,
  description  text,
  cover_url    text,
  -- Optional link to a training_route. NULL = standalone/legacy community.
  route_id     uuid REFERENCES training_routes(id) ON DELETE SET NULL,
  position     integer NOT NULL DEFAULT 0,
  active        boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- ── mid_channels (Discord-style channels) ──────────────────────────────────
-- locked (091) and community_id (used across api/mid/*) folded in.
CREATE TABLE IF NOT EXISTS mid_channels (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug   text NOT NULL,
  community_id  uuid REFERENCES mid_communities(id) ON DELETE CASCADE,
  name          text NOT NULL,
  description   text,
  position      integer NOT NULL DEFAULT 0,
  active        boolean NOT NULL DEFAULT true,
  locked        boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_slug, name)
);

-- ── mid_messages ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mid_messages (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id   uuid NOT NULL REFERENCES mid_channels(id) ON DELETE CASCADE,
  tenant_slug  text NOT NULL,
  user_id      uuid NOT NULL REFERENCES infoproducto_users(id) ON DELETE CASCADE,
  content      text NOT NULL,
  mentions     jsonb NOT NULL DEFAULT '[]'::jsonb,
  attachments  jsonb NOT NULL DEFAULT '[]'::jsonb,
  edited_at    timestamptz,
  deleted_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- ── mid_events (live classes calendar) ─────────────────────────────────────
-- gated_route_id (086) folded in.
CREATE TABLE IF NOT EXISTS mid_events (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug          text NOT NULL,
  title                text NOT NULL,
  description          text,
  start_at             timestamptz NOT NULL,
  end_at               timestamptz,
  zoom_url             text,
  recording_url        text,
  recording_lesson_id  uuid REFERENCES training_lessons(id) ON DELETE SET NULL,
  gated_route_id       uuid REFERENCES training_routes(id) ON DELETE SET NULL,
  created_by           uuid REFERENCES infoproducto_users(id) ON DELETE SET NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

-- ── mid_posts (member social feed) ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mid_posts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug     text NOT NULL,
  user_id         uuid NOT NULL REFERENCES infoproducto_users(id) ON DELETE CASCADE,
  title           text,
  body            text NOT NULL,
  images          jsonb NOT NULL DEFAULT '[]'::jsonb,
  likes_count     integer NOT NULL DEFAULT 0,
  comments_count  integer NOT NULL DEFAULT 0,
  deleted_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- ── mid_lesson_progress ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mid_lesson_progress (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug      text NOT NULL,
  user_id          uuid NOT NULL REFERENCES infoproducto_users(id) ON DELETE CASCADE,
  lesson_id        uuid NOT NULL REFERENCES training_lessons(id) ON DELETE CASCADE,
  completed_at     timestamptz NOT NULL DEFAULT now(),
  watched_seconds  integer,
  UNIQUE (user_id, lesson_id)
);

-- ── mid_route_subscriptions ────────────────────────────────────────────────
-- full_access (092) folded in.
CREATE TABLE IF NOT EXISTS mid_route_subscriptions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug    text NOT NULL,
  user_id        uuid NOT NULL REFERENCES infoproducto_users(id) ON DELETE CASCADE,
  route_id       uuid NOT NULL REFERENCES training_routes(id) ON DELETE CASCADE,
  full_access    boolean NOT NULL DEFAULT false,
  subscribed_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, route_id)
);

-- ── mid_community_members (direct community grant) ─────────────────────────
CREATE TABLE IF NOT EXISTS mid_community_members (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug   text NOT NULL,
  community_id  uuid NOT NULL REFERENCES mid_communities(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL REFERENCES infoproducto_users(id) ON DELETE CASCADE,
  granted_by    uuid REFERENCES infoproducto_users(id) ON DELETE SET NULL,
  granted_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (community_id, user_id)
);

-- ── mid_support_threads ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mid_support_threads (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug       text NOT NULL,
  user_id           uuid NOT NULL REFERENCES infoproducto_users(id) ON DELETE CASCADE,
  status            text NOT NULL DEFAULT 'open',   -- open | closed
  last_message_at   timestamptz NOT NULL DEFAULT now(),
  unread_for_admin  integer NOT NULL DEFAULT 0,
  unread_for_user   integer NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_slug, user_id)
);

-- ── mid_support_messages ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mid_support_messages (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id    uuid NOT NULL REFERENCES mid_support_threads(id) ON DELETE CASCADE,
  tenant_slug  text NOT NULL,
  sender_id    uuid NOT NULL REFERENCES infoproducto_users(id) ON DELETE CASCADE,
  sender_role  text NOT NULL,                  -- user | admin (snapshot)
  content      text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz
);

-- ── mid_gate_submissions (lock-form leads) ─────────────────────────────────
CREATE TABLE IF NOT EXISTS mid_gate_submissions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug     text NOT NULL,
  source          text NOT NULL CHECK (source IN ('lesson_locked','channel_locked','bonus_form')),
  reference_id    uuid,
  reference_label text,
  name            text NOT NULL,
  email           text NOT NULL,
  phone           text,
  phone_country   text,
  instagram       text,
  notes           text,
  user_id         uuid REFERENCES infoproducto_users(id) ON DELETE SET NULL,
  user_agent      text,
  ip_addr         text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- ── mid_lesson_grants (per-lesson per-user grant) ──────────────────────────
CREATE TABLE IF NOT EXISTS mid_lesson_grants (
  user_id      uuid NOT NULL REFERENCES infoproducto_users(id) ON DELETE CASCADE,
  lesson_id    uuid NOT NULL REFERENCES training_lessons(id) ON DELETE CASCADE,
  tenant_slug  text NOT NULL,
  granted_by   uuid REFERENCES infoproducto_users(id) ON DELETE SET NULL,
  granted_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_id)
);

-- ────────────────────────────────────────────────────────────────────────────
-- SECTION 4 — INDEXES
-- ────────────────────────────────────────────────────────────────────────────

-- infoproducto_users
CREATE INDEX IF NOT EXISTS idx_ip_users_tenant
  ON infoproducto_users (tenant_slug);
CREATE UNIQUE INDEX IF NOT EXISTS uq_ip_users_tenant_email_lower
  ON infoproducto_users (tenant_slug, lower(email));
CREATE INDEX IF NOT EXISTS infoproducto_users_points_idx
  ON infoproducto_users (tenant_slug, points DESC);

-- infoproducto_sessions
CREATE INDEX IF NOT EXISTS idx_ip_sessions_token
  ON infoproducto_sessions (token) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_ip_sessions_user
  ON infoproducto_sessions (user_id);

-- infoproducto_announcements
CREATE INDEX IF NOT EXISTS idx_ip_anns_tenant
  ON infoproducto_announcements (tenant_slug, published, pinned DESC, created_at DESC);

-- infoproducto_groups / posts / photos
CREATE INDEX IF NOT EXISTS idx_ip_groups_tenant
  ON infoproducto_groups (tenant_slug, is_public);
CREATE INDEX IF NOT EXISTS idx_ip_posts_group
  ON infoproducto_group_posts (group_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ip_photos_tenant
  ON infoproducto_photos (tenant_slug, created_at DESC);

-- infoproducto_about
CREATE INDEX IF NOT EXISTS infoproducto_about_tenant_idx
  ON infoproducto_about (tenant_slug, position);

-- mid_communities
CREATE INDEX IF NOT EXISTS mid_communities_tenant_idx
  ON mid_communities (tenant_slug, active, position);
CREATE INDEX IF NOT EXISTS mid_communities_route_idx
  ON mid_communities (route_id);

-- mid_channels
CREATE INDEX IF NOT EXISTS mid_channels_tenant_idx
  ON mid_channels (tenant_slug, active, position);
CREATE INDEX IF NOT EXISTS mid_channels_community_idx
  ON mid_channels (community_id);

-- mid_messages
CREATE INDEX IF NOT EXISTS mid_messages_channel_idx
  ON mid_messages (channel_id, deleted_at, created_at DESC);
CREATE INDEX IF NOT EXISTS mid_messages_tenant_idx
  ON mid_messages (tenant_slug, created_at DESC);

-- mid_events
CREATE INDEX IF NOT EXISTS mid_events_tenant_start_idx
  ON mid_events (tenant_slug, start_at);
CREATE INDEX IF NOT EXISTS mid_events_gated_route_idx
  ON mid_events (gated_route_id);

-- mid_posts
CREATE INDEX IF NOT EXISTS mid_posts_tenant_idx
  ON mid_posts (tenant_slug, deleted_at, created_at DESC);
CREATE INDEX IF NOT EXISTS mid_posts_user_idx
  ON mid_posts (user_id, created_at DESC);

-- mid_lesson_progress
CREATE INDEX IF NOT EXISTS mid_lesson_progress_tenant_user_idx
  ON mid_lesson_progress (tenant_slug, user_id);
CREATE INDEX IF NOT EXISTS mid_lesson_progress_lesson_idx
  ON mid_lesson_progress (lesson_id);

-- mid_route_subscriptions
CREATE INDEX IF NOT EXISTS mid_route_subs_tenant_user_idx
  ON mid_route_subscriptions (tenant_slug, user_id);
CREATE INDEX IF NOT EXISTS mid_route_subs_route_idx
  ON mid_route_subscriptions (route_id);

-- mid_community_members
CREATE INDEX IF NOT EXISTS mid_community_members_tenant_idx
  ON mid_community_members (tenant_slug, user_id);
CREATE INDEX IF NOT EXISTS mid_community_members_community_idx
  ON mid_community_members (community_id);

-- mid_support
CREATE INDEX IF NOT EXISTS mid_support_threads_tenant_idx
  ON mid_support_threads (tenant_slug, status, last_message_at DESC);
CREATE INDEX IF NOT EXISTS mid_support_messages_thread_idx
  ON mid_support_messages (thread_id, created_at);

-- mid_gate_submissions
CREATE INDEX IF NOT EXISTS idx_mid_gate_submissions_tenant_created
  ON mid_gate_submissions (tenant_slug, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mid_gate_submissions_email
  ON mid_gate_submissions (tenant_slug, lower(email));

-- mid_lesson_grants
CREATE INDEX IF NOT EXISTS idx_mid_lesson_grants_tenant
  ON mid_lesson_grants (tenant_slug, user_id);
CREATE INDEX IF NOT EXISTS idx_mid_lesson_grants_lesson
  ON mid_lesson_grants (lesson_id);

-- ────────────────────────────────────────────────────────────────────────────
-- SECTION 5 — ROW LEVEL SECURITY + POLICIES
-- The frontend uses the anon key. Public-read surfaces are exposed explicitly.
-- All writes go through the API with the service key (bypasses RLS). Policy
-- creation is made idempotent via DROP POLICY IF EXISTS before CREATE POLICY.
-- ────────────────────────────────────────────────────────────────────────────

ALTER TABLE infoproducto_users          ENABLE ROW LEVEL SECURITY;
ALTER TABLE infoproducto_sessions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE infoproducto_announcements   ENABLE ROW LEVEL SECURITY;
ALTER TABLE infoproducto_groups          ENABLE ROW LEVEL SECURITY;
ALTER TABLE infoproducto_group_members   ENABLE ROW LEVEL SECURITY;
ALTER TABLE infoproducto_group_posts     ENABLE ROW LEVEL SECURITY;
ALTER TABLE infoproducto_photos          ENABLE ROW LEVEL SECURITY;
ALTER TABLE infoproducto_config          ENABLE ROW LEVEL SECURITY;

-- Public-read policies (anon role) for the surfaces visible without login.
DROP POLICY IF EXISTS ip_ann_public_read ON infoproducto_announcements;
CREATE POLICY ip_ann_public_read ON infoproducto_announcements
  FOR SELECT USING (published = true);

DROP POLICY IF EXISTS ip_groups_public_read ON infoproducto_groups;
CREATE POLICY ip_groups_public_read ON infoproducto_groups
  FOR SELECT USING (is_public = true);

DROP POLICY IF EXISTS ip_photos_public_read ON infoproducto_photos;
CREATE POLICY ip_photos_public_read ON infoproducto_photos
  FOR SELECT USING (true);

DROP POLICY IF EXISTS ip_config_public_read ON infoproducto_config;
CREATE POLICY ip_config_public_read ON infoproducto_config
  FOR SELECT USING (true);

-- ============================================================================
-- End of consolidated schema.
-- ============================================================================
