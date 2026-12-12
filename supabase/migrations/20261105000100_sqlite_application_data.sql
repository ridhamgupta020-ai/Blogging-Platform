-- Add privileged destinations for SQLite-owned application and payment data.
-- Source records are mapped separately so existing public content columns stay private.
create table if not exists public.membership_plans (
  id uuid primary key default extensions.gen_random_uuid(),
  slug text not null unique check (char_length(slug) between 1 and 80),
  name text not null check (char_length(name) between 1 and 120),
  price_inr numeric(12, 2) not null default 0 check (price_inr >= 0),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  description text not null default '',
  annual_days integer not null default 365 check (annual_days > 0),
  is_active boolean not null default true,
  recommended boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.membership_features (
  id uuid primary key default extensions.gen_random_uuid(),
  slug text not null unique check (char_length(slug) between 1 and 100),
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  minimum_plan text not null default 'free',
  active boolean not null default true,
  usage_limit integer check (usage_limit is null or usage_limit >= 0),
  reset_period text,
  created_at timestamptz not null default now()
);

create table if not exists public.plan_features (
  id uuid primary key default extensions.gen_random_uuid(),
  plan_id uuid not null references public.membership_plans(id) on delete cascade,
  feature_id uuid not null references public.membership_features(id) on delete cascade,
  unique (plan_id, feature_id)
);

create table if not exists public.user_memberships (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  plan_id uuid not null references public.membership_plans(id) on delete restrict,
  payment_id text,
  order_id text,
  activation_date timestamptz not null default now(),
  expiry_date timestamptz,
  membership_status text not null default 'active'
    check (membership_status in ('active', 'expired', 'cancelled', 'pending')),
  amount_paid numeric(12, 2) not null default 0 check (amount_paid >= 0),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, order_id)
);

create table if not exists public.payment_transactions (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  plan_id uuid not null references public.membership_plans(id) on delete restrict,
  payment_id text,
  order_id text not null unique,
  payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'failed', 'cancelled')),
  provider text not null default 'razorpay',
  amount numeric(12, 2) not null check (amount >= 0),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_webhook_events (
  id uuid primary key default extensions.gen_random_uuid(),
  event_id text not null unique,
  provider text not null,
  event_type text not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.membership_audit_logs (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  plan_id uuid references public.membership_plans(id) on delete set null,
  action text not null,
  reason text,
  details text,
  created_at timestamptz not null default now()
);

create table if not exists public.legacy_imports (
  id uuid primary key default extensions.gen_random_uuid(),
  source_table text not null check (source_table in ('legacy_imports', 'legacy_import_records')),
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_id text not null,
  source_blog_id text not null,
  blog_id uuid references public.blogs(id) on delete set null,
  unique (source_table, user_id, source_id)
);

create table if not exists public.sqlite_migration_records (
  source_key text not null,
  source_table text not null,
  source_id text not null,
  target_table text not null,
  target_id uuid not null,
  checksum text,
  migrated_at timestamptz not null default now(),
  primary key (source_key, source_table, source_id),
  unique (source_key, target_table, target_id)
);

alter table public.contact_messages
  add column if not exists source_message_id text;
create unique index if not exists contact_messages_source_message_idx
  on public.contact_messages (source_message_id)
  where source_message_id is not null;

create index if not exists user_memberships_user_expiry_idx
  on public.user_memberships (user_id, expiry_date desc);
create index if not exists payment_transactions_user_created_idx
  on public.payment_transactions (user_id, created_at desc);
create index if not exists payment_webhook_events_created_idx
  on public.payment_webhook_events (created_at desc);
create index if not exists membership_audit_logs_user_created_idx
  on public.membership_audit_logs (user_id, created_at desc);

alter table public.contact_messages enable row level security;
alter table public.membership_plans enable row level security;
alter table public.membership_features enable row level security;
alter table public.plan_features enable row level security;
alter table public.user_memberships enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.payment_webhook_events enable row level security;
alter table public.membership_audit_logs enable row level security;
alter table public.legacy_imports enable row level security;
alter table public.sqlite_migration_records enable row level security;

revoke all on public.contact_messages, public.membership_plans, public.membership_features,
  public.plan_features, public.user_memberships, public.payment_transactions,
  public.payment_webhook_events, public.membership_audit_logs, public.legacy_imports,
  public.sqlite_migration_records from public, anon, authenticated;
grant all on public.contact_messages, public.membership_plans, public.membership_features,
  public.plan_features, public.user_memberships, public.payment_transactions,
  public.payment_webhook_events, public.membership_audit_logs, public.legacy_imports,
  public.sqlite_migration_records to service_role;
