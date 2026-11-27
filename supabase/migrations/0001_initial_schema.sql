-- =============================================================
-- 0001_initial_schema.sql
-- Full normalized schema for the research dashboard.
-- Run once on a fresh Supabase project.
-- =============================================================

-- ─────────────────────────────────────────────
-- EXTENSIONS
-- ─────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "pgcrypto";


-- ─────────────────────────────────────────────
-- ENUM TYPES
-- ─────────────────────────────────────────────
CREATE TYPE user_type_enum       AS ENUM ('fan', 'player', 'agent', 'club', 'investor');
CREATE TYPE subscription_status  AS ENUM ('trialing', 'active', 'past_due', 'canceled', 'expired');
CREATE TYPE order_status         AS ENUM ('pending', 'paid', 'refunded', 'failed');
CREATE TYPE product_kind         AS ENUM ('credit_pack', 'report', 'report_item');
CREATE TYPE billing_interval     AS ENUM ('month', 'year');
CREATE TYPE page_status          AS ENUM ('draft', 'published', 'archived');
CREATE TYPE feature_kind         AS ENUM ('counter', 'gauge', 'boolean');
CREATE TYPE credit_reason        AS ENUM ('purchase', 'usage', 'refund', 'bonus');
CREATE TYPE redirect_code        AS ENUM ('301', '302', '307', '308');


-- ─────────────────────────────────────────────
-- SITES
-- ─────────────────────────────────────────────
CREATE TABLE cms_sites (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        text        NOT NULL UNIQUE,          -- e.g. 'football-analytics'
  domain      text,
  config      jsonb       NOT NULL DEFAULT '{}',    -- arbitrary per-site settings
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);


-- ─────────────────────────────────────────────
-- USERS
-- ─────────────────────────────────────────────
CREATE TABLE site_users (
  id          uuid             PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id     uuid             NOT NULL REFERENCES cms_sites(id) ON DELETE CASCADE,
  email       text             NOT NULL,
  user_type   user_type_enum   NOT NULL DEFAULT 'fan',
  created_at  timestamptz      NOT NULL DEFAULT now(),
  updated_at  timestamptz      NOT NULL DEFAULT now(),
  UNIQUE (site_id, email)
);

CREATE INDEX site_users_site_id_idx    ON site_users (site_id);
CREATE INDEX site_users_created_at_idx ON site_users (created_at);
CREATE INDEX site_users_user_type_idx  ON site_users (site_id, user_type);

CREATE TABLE auth_refresh_tokens (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES site_users(id) ON DELETE CASCADE,
  token_hash  text        NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX auth_tokens_user_id_idx    ON auth_refresh_tokens (user_id);
-- Only index live tokens (not revoked)
CREATE INDEX auth_tokens_expires_at_idx ON auth_refresh_tokens (expires_at)
  WHERE revoked_at IS NULL;


-- ─────────────────────────────────────────────
-- BILLING – PLANS
-- ─────────────────────────────────────────────
CREATE TABLE billing_plans (
  id               uuid             PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text             NOT NULL,
  billing_interval billing_interval NOT NULL,
  amount           integer          NOT NULL CHECK (amount >= 0),  -- cents
  currency         char(3)          NOT NULL DEFAULT 'eur',
  role_id          text,
  active           boolean          NOT NULL DEFAULT true,
  created_at       timestamptz      NOT NULL DEFAULT now(),
  updated_at       timestamptz      NOT NULL DEFAULT now()
);

CREATE INDEX billing_plans_active_idx ON billing_plans (active);


-- ─────────────────────────────────────────────
-- BILLING – SUBSCRIPTIONS
-- ─────────────────────────────────────────────
CREATE TABLE billing_subscriptions (
  id                   uuid                PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              uuid                NOT NULL REFERENCES site_users(id) ON DELETE CASCADE,
  plan_id              uuid                NOT NULL REFERENCES billing_plans(id),
  status               subscription_status NOT NULL DEFAULT 'trialing',
  cancel_at_period_end boolean             NOT NULL DEFAULT false,
  current_period_start timestamptz         NOT NULL,
  current_period_end   timestamptz         NOT NULL,
  created_at           timestamptz         NOT NULL DEFAULT now(),
  updated_at           timestamptz         NOT NULL DEFAULT now()
);

CREATE INDEX billing_subs_user_id_idx    ON billing_subscriptions (user_id);
CREATE INDEX billing_subs_plan_id_idx    ON billing_subscriptions (plan_id);
CREATE INDEX billing_subs_status_idx     ON billing_subscriptions (status);
CREATE INDEX billing_subs_created_at_idx ON billing_subscriptions (created_at);


-- ─────────────────────────────────────────────
-- BILLING – INVOICES (recurring subscription payments)
-- ─────────────────────────────────────────────
CREATE TABLE billing_invoices (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid        NOT NULL REFERENCES billing_subscriptions(id),
  user_id         uuid        NOT NULL REFERENCES site_users(id),
  amount_paid     integer     NOT NULL CHECK (amount_paid >= 0),  -- cents
  currency        char(3)     NOT NULL DEFAULT 'eur',
  paid_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX billing_invoices_sub_id_idx  ON billing_invoices (subscription_id);
CREATE INDEX billing_invoices_user_id_idx ON billing_invoices (user_id);
CREATE INDEX billing_invoices_paid_at_idx ON billing_invoices (paid_at)
  WHERE paid_at IS NOT NULL;


-- ─────────────────────────────────────────────
-- BILLING – ORDERS (one-off purchases)
-- ─────────────────────────────────────────────
CREATE TABLE billing_orders (
  id           uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid         NOT NULL REFERENCES site_users(id),
  product_id   text         NOT NULL,
  product_name text         NOT NULL,
  product_kind product_kind NOT NULL,
  amount_paid  integer      NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),  -- cents
  currency     char(3)      NOT NULL DEFAULT 'eur',
  status       order_status NOT NULL DEFAULT 'pending',
  paid_at      timestamptz,
  created_at   timestamptz  NOT NULL DEFAULT now()
);

CREATE INDEX billing_orders_user_id_idx      ON billing_orders (user_id);
CREATE INDEX billing_orders_status_idx       ON billing_orders (status);
CREATE INDEX billing_orders_paid_at_idx      ON billing_orders (paid_at) WHERE paid_at IS NOT NULL;
CREATE INDEX billing_orders_product_kind_idx ON billing_orders (product_kind);
CREATE INDEX billing_orders_product_id_idx   ON billing_orders (product_id);


-- ─────────────────────────────────────────────
-- BILLING – FEATURES (product feature catalog)
-- ─────────────────────────────────────────────
CREATE TABLE billing_features (
  key         text         PRIMARY KEY,
  name        text         NOT NULL,
  kind        feature_kind NOT NULL DEFAULT 'counter',
  unit        text,
  credit_cost numeric(10,4) NOT NULL DEFAULT 0,
  active      boolean      NOT NULL DEFAULT true,
  created_at  timestamptz  NOT NULL DEFAULT now()
);


-- ─────────────────────────────────────────────
-- BILLING – USAGE
-- ─────────────────────────────────────────────
CREATE TABLE billing_usage (
  id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid          NOT NULL REFERENCES site_users(id),
  feature_key text          NOT NULL REFERENCES billing_features(key),
  quantity    integer       NOT NULL DEFAULT 1 CHECK (quantity > 0),
  credits     numeric(10,4) NOT NULL DEFAULT 0,
  created_at  timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX billing_usage_user_id_idx     ON billing_usage (user_id);
CREATE INDEX billing_usage_feature_key_idx ON billing_usage (feature_key);
CREATE INDEX billing_usage_created_at_idx  ON billing_usage (created_at);


-- ─────────────────────────────────────────────
-- BILLING – CREDIT LEDGER
-- ─────────────────────────────────────────────
-- delta > 0 = credit added, delta < 0 = credits consumed.
-- Balance = SUM(delta) per user.
CREATE TABLE billing_credit_ledger (
  id         uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid          NOT NULL REFERENCES site_users(id),
  delta      integer       NOT NULL,
  reason     credit_reason NOT NULL,
  ref_id     uuid,          -- points to billing_orders.id or billing_usage.id
  created_at timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX billing_credit_ledger_user_id_idx    ON billing_credit_ledger (user_id);
CREATE INDEX billing_credit_ledger_created_at_idx ON billing_credit_ledger (created_at);


-- ─────────────────────────────────────────────
-- BILLING – REPORT ARTIFACTS
-- ─────────────────────────────────────────────
CREATE TABLE billing_report_artifacts (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL REFERENCES site_users(id),
  order_id     uuid        REFERENCES billing_orders(id),
  storage_key  text        NOT NULL,
  expires_at   timestamptz NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX billing_reports_user_id_idx    ON billing_report_artifacts (user_id);
CREATE INDEX billing_reports_expires_at_idx ON billing_report_artifacts (expires_at);


-- ─────────────────────────────────────────────
-- CMS – LANGUAGES
-- ─────────────────────────────────────────────
CREATE TABLE cms_languages (
  code   char(5)  PRIMARY KEY,  -- ISO 639-1: 'en', 'fr', 'es'
  name   text     NOT NULL,
  active boolean  NOT NULL DEFAULT true
);

INSERT INTO cms_languages (code, name) VALUES
  ('en', 'English'),
  ('fr', 'French'),
  ('es', 'Spanish');


-- ─────────────────────────────────────────────
-- CMS – PAGES
-- ─────────────────────────────────────────────
CREATE TABLE cms_pages (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id      uuid        NOT NULL REFERENCES cms_sites(id) ON DELETE CASCADE,
  slug         text        NOT NULL,
  title        text,
  status       page_status NOT NULL DEFAULT 'draft',
  locale       char(5)     REFERENCES cms_languages(code),
  author_id    uuid        REFERENCES site_users(id),
  published_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, slug, locale)
);

CREATE INDEX cms_pages_site_id_idx ON cms_pages (site_id);
CREATE INDEX cms_pages_status_idx  ON cms_pages (site_id, status);
CREATE INDEX cms_pages_locale_idx  ON cms_pages (site_id, locale);


-- ─────────────────────────────────────────────
-- CMS – REVISIONS (edit history per page)
-- ─────────────────────────────────────────────
CREATE TABLE cms_revisions (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id    uuid        NOT NULL REFERENCES cms_pages(id) ON DELETE CASCADE,
  author_id  uuid        REFERENCES site_users(id),
  snapshot   jsonb       NOT NULL DEFAULT '{}',  -- content at save time
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX cms_revisions_page_id_idx    ON cms_revisions (page_id);
CREATE INDEX cms_revisions_created_at_idx ON cms_revisions (created_at);


-- ─────────────────────────────────────────────
-- CMS – REDIRECTS
-- ─────────────────────────────────────────────
CREATE TABLE cms_redirects (
  id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id     uuid          NOT NULL REFERENCES cms_sites(id) ON DELETE CASCADE,
  from_path   text          NOT NULL,
  to_path     text          NOT NULL,
  status_code redirect_code NOT NULL DEFAULT '301',
  enabled     boolean       NOT NULL DEFAULT true,
  created_at  timestamptz   NOT NULL DEFAULT now(),
  UNIQUE (site_id, from_path)
);

CREATE INDEX cms_redirects_site_id_idx ON cms_redirects (site_id, enabled);


-- ─────────────────────────────────────────────
-- CMS – MEDIA
-- ─────────────────────────────────────────────
CREATE TABLE cms_media (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id     uuid        NOT NULL REFERENCES cms_sites(id) ON DELETE CASCADE,
  filename    text        NOT NULL,
  mime_type   text,
  size_bytes  bigint      NOT NULL DEFAULT 0,
  storage_key text        NOT NULL UNIQUE,
  alt_text    text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX cms_media_site_id_idx ON cms_media (site_id);
CREATE INDEX cms_media_created_at_idx ON cms_media (created_at);


-- ─────────────────────────────────────────────
-- CMS – AUDIT LOG
-- Append-only; use bigserial so it stays naturally ordered.
-- ─────────────────────────────────────────────
CREATE TABLE cms_audit_log (
  id         bigserial   PRIMARY KEY,
  site_id    uuid        REFERENCES cms_sites(id),
  user_id    uuid        REFERENCES site_users(id),
  action     text        NOT NULL,  -- 'create' | 'update' | 'delete' | 'publish' …
  entity     text        NOT NULL,  -- 'page' | 'media' | 'redirect' …
  entity_id  text,
  diff       jsonb,                 -- {before, after} when useful
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX cms_audit_log_site_id_idx    ON cms_audit_log (site_id);
CREATE INDEX cms_audit_log_created_at_idx ON cms_audit_log (created_at);
CREATE INDEX cms_audit_log_entity_idx     ON cms_audit_log (entity, entity_id);


-- ─────────────────────────────────────────────
-- CATALOGS
-- ─────────────────────────────────────────────
CREATE TABLE catalogs (
  key        text        PRIMARY KEY,
  site_id    uuid        NOT NULL REFERENCES cms_sites(id) ON DELETE CASCADE,
  name       text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX catalogs_site_id_idx ON catalogs (site_id);

CREATE TABLE catalog_items (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  catalog_key     text        NOT NULL REFERENCES catalogs(key) ON DELETE CASCADE,
  external_id     text        NOT NULL,
  name            text,
  data            jsonb       NOT NULL DEFAULT '{}',
  visible_on_site boolean     NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (catalog_key, external_id)
);

CREATE INDEX catalog_items_catalog_key_idx ON catalog_items (catalog_key);
CREATE INDEX catalog_items_visible_idx     ON catalog_items (catalog_key, visible_on_site);


-- ─────────────────────────────────────────────
-- DASHBOARD CACHE  (replaces rd_store)
-- Keyed by (site, kind, range) so lookups hit the PK directly.
-- expires_at index allows cheap TTL cleanup.
-- ─────────────────────────────────────────────
CREATE TABLE rd_cache (
  site        text        NOT NULL,
  kind        text        NOT NULL,  -- 'users' | 'revenue' | 'content' | 'cms'
  range       text        NOT NULL,  -- '7d' | '30d' | '90d' | '12m'
  data        jsonb       NOT NULL,
  expires_at  timestamptz NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (site, kind, range)
);

CREATE INDEX rd_cache_expires_at_idx ON rd_cache (expires_at);
