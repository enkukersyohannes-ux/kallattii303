-- Supabase PostgreSQL Schema for Calendar / Safe Space & Enat Bank
-- Run this once in your Supabase Dashboard -> SQL Editor.
-- All tables enable Row Level Security (RLS) with no anonymous public policies
-- so access happens strictly through authenticated Express server routes.

create table if not exists public.community_reports (
  id uuid primary key,
  created_at timestamptz not null default now(),
  encrypted_blob jsonb not null,
  recipient_id text not null default 'ewla-intake-desk-et',
  delivery_status text not null default 'stored_for_intake'
);

create table if not exists public.survivor_vaults (
  vault_id text primary key,
  client_salt text not null,
  server_salt text not null,
  verifier_hash text not null,
  encrypted_contacts jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.survivor_reports (
  id text primary key,
  vault_id text not null references public.survivor_vaults(vault_id) on delete cascade,
  iv text not null,
  ciphertext text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_survivor_reports_vault_id
  on public.survivor_reports (vault_id, created_at desc);

create table if not exists public.financial_admin_auth (
  id integer primary key check (id = 1),
  salt text not null,
  hash text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.financial_members (
  member_id text primary key,
  vault_id text not null unique references public.survivor_vaults(vault_id) on delete cascade,
  full_name text not null default '',
  id_last4 text not null default '',
  phone text not null default '',
  kyc_status text not null default 'unverified' check (kyc_status in ('unverified', 'pending', 'verified')),
  monthly_income_etb integer not null default 0,
  consent_accepted_at timestamptz,
  partner_institution text not null default 'Authorized Partner MFI / Enat Women Desk',
  savings_balance_etb integer not null default 0,
  savings_goal jsonb,
  transactions jsonb not null default '[]'::jsonb,
  reminders jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.financial_loans (
  id text primary key,
  member_id text not null references public.financial_members(member_id) on delete cascade,
  applicant_name text not null,
  amount_etb integer not null,
  purpose text not null,
  term_months integer not null,
  annual_rate_pct numeric not null default 12,
  service_fee_etb integer not null,
  monthly_installment_etb integer not null,
  total_repayment_etb integer not null,
  remaining_balance_etb integer not null,
  monthly_income_etb integer not null,
  affordability_ratio_pct integer not null,
  partner_institution text not null,
  status text not null default 'submitted' check (status in ('submitted', 'under_review', 'approved', 'rejected')),
  decision_note text not null default '',
  repayments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_financial_loans_member_id
  on public.financial_loans (member_id, created_at desc);

create table if not exists public.financial_support_requests (
  id text primary key,
  member_id text not null references public.financial_members(member_id) on delete cascade,
  applicant_name text not null,
  topic text not null,
  preferred_method text not null,
  note text not null,
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  admin_note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_financial_support_member_id
  on public.financial_support_requests (member_id, created_at desc);

create table if not exists public.financial_audit_log (
  id uuid primary key,
  timestamp timestamptz not null default now(),
  actor_role text not null check (actor_role in ('member', 'admin', 'partner_lender')),
  actor_ref text not null,
  action text not null,
  details text not null,
  aml_check_passed boolean not null default true
);

create index if not exists idx_financial_audit_timestamp
  on public.financial_audit_log (timestamp desc);

create table if not exists public.ussd_sessions (
  id uuid primary key,
  channel text not null check (channel in ('telecom', 'in_app')),
  service_code text not null default '*845#',
  language text not null default 'en',
  menu_path text not null default '',
  response_mode text not null check (response_mode in ('CON', 'END')),
  vault_id text references public.survivor_vaults(vault_id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ussd_sessions_created_at
  on public.ussd_sessions (created_at desc);

-- Strict Row Level Security: server service_role bypasses RLS; anonymous browser access blocked.
alter table public.community_reports enable row level security;
alter table public.survivor_vaults enable row level security;
alter table public.survivor_reports enable row level security;
alter table public.financial_admin_auth enable row level security;
alter table public.financial_members enable row level security;
alter table public.financial_loans enable row level security;
alter table public.financial_support_requests enable row level security;
alter table public.financial_audit_log enable row level security;
alter table public.ussd_sessions enable row level security;
