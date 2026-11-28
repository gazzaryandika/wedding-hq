-- Wedding HQ schema, from PRD 02 (Data Model).
-- Every table: RLS on, readable and writable only by the two active profiles.
-- Run with: supabase db push   (never from the app)

create extension if not exists pgcrypto;

-- ---------- enums ----------
create type person as enum ('gazza', 'puteri');
create type pic as enum ('gazza', 'puteri', 'berdua', 'lainnya');
create type task_status as enum ('belum', 'jalan', 'nunggu', 'kelar', 'batal');
create type milestone_kind as enum ('keluarga', 'vendor', 'legal', 'acara', 'hari_h');
create type guest_side as enum ('gazza', 'puteri', 'bersama');
create type guest_relation as enum ('keluarga_dekat', 'keluarga_sedang', 'teman', 'kolega', 'lainnya');
create type guest_likelihood as enum ('pasti', 'mungkin', 'kayaknya_enggak');
create type guest_stage as enum ('draft', 'disetujui_ortu', 'diundang', 'hadir', 'tidak_hadir');
create type invite_type as enum ('fisik', 'digital', 'keduanya');
create type vendor_status as enum ('lead', 'dihubungi', 'quoted', 'shortlist', 'booked', 'ditolak');
create type review as enum ('ya', 'mungkin', 'tidak');
create type payer as enum ('tabungan_bersama', 'gazza', 'puteri', 'keluarga_gazza', 'keluarga_puteri', 'tbd');
create type line_source as enum ('paket_vendor', 'harga_vendor', 'estimasi', 'otomatis', 'manual');
create type payment_kind as enum ('dp', 'termin', 'pelunasan', 'tambahan');
create type payment_status as enum ('terjadwal', 'lunas', 'batal');
create type currency as enum ('IDR', 'EUR', 'EMAS');
create type expense_kind as enum ('pembayaran', 'pinjaman', 'koreksi');
create type question_status as enum ('terbuka', 'terjawab', 'ditunda');
create type reminder_channel as enum ('push', 'inbox', 'email', 'kalender');
create type reminder_status as enum ('aktif', 'terkirim', 'ditunda', 'selesai', 'batal');
create type date_status as enum ('target', 'tentatif', 'fix');

-- ---------- helper: who is allowed ----------
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  person person not null unique,
  display_name text not null,
  role_label text,
  login_email text not null,
  timezone text not null,
  wa_number text,
  color text not null default 'gazza',
  notify_push boolean not null default true,
  notify_email boolean not null default false,
  digest_weekday int not null default 1,
  digest_time time not null default '08:00',
  quiet_from time not null default '22:00',
  quiet_to time not null default '07:00',
  calendar_token_hash text,
  last_seen_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and active)
$$;

-- ---------- audit columns + activity log (P02 §1, §4.25) ----------
create table activity_log (
  id uuid primary key default gen_random_uuid(),
  actor uuid references profiles (id),
  action text not null,
  entity_type text not null,
  entity_id uuid not null,
  entity_label text,
  changes jsonb,
  created_at timestamptz not null default now()
);

create or replace function touch_audit() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := coalesce(new.created_at, now());
    new.created_by := coalesce(new.created_by, auth.uid());
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

create or replace function log_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  label text := coalesce(rec ->> 'title', rec ->> 'name', rec ->> 'label', rec ->> 'purpose', rec ->> 'question');
  act text := lower(tg_op);
  diff jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(key, jsonb_build_object('old', to_jsonb(old) -> key, 'new', value))
      into diff
      from jsonb_each(to_jsonb(new))
     where to_jsonb(old) -> key is distinct from value and key not in ('updated_at', 'updated_by');
    if diff is null then return new; end if;
    if (diff ? 'status') and (rec ->> 'status') = 'kelar' then act := 'complete'; end if;
  elsif tg_op = 'DELETE' then
    diff := rec;
  end if;
  insert into activity_log (actor, action, entity_type, entity_id, entity_label, changes)
  -- settings is a single row with id 1, not a uuid: log it under a fixed placeholder id.
  values (auth.uid(), act, tg_table_name,
          case when tg_table_name = 'settings' then '00000000-0000-0000-0000-000000000000'::uuid else (rec ->> 'id')::uuid end,
          label, diff);
  return coalesce(new, old);
end $$;

-- ---------- tables (P02 §4) ----------
create table settings (
  id int primary key default 1 check (id = 1),
  wedding_date date,
  wedding_date_status date_status not null default 'target',
  target_month date not null,
  akad_time time,
  resepsi_time time,
  city text not null,
  budget_ceiling bigint not null check (budget_ceiling > 0),
  contingency_pct numeric(4,1) not null default 12.0,
  package_pax int not null default 100,           -- fallback only
  extra_pax_price bigint not null,                 -- fallback only
  attendance_weights jsonb not null default '{"pasti":1,"mungkin":0.5,"kayaknya_enggak":0.1}',
  eur_idr_rate numeric(10,2) not null,
  eur_rate_date date not null,
  gold_price_per_gram bigint not null,
  gold_price_date date not null,
  monthly_deposit_target jsonb not null default '{}',
  deposit_day int not null default 12,
  guest_count_mode text not null default 'pasti_mungkin',
  wa_templates jsonb not null default '{}',
  vault_last_sync_at timestamptz,
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table vendor_categories (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  budget_group text not null,
  target_amount bigint,
  tier_low bigint, tier_mid bigint, tier_high bigint,
  required boolean not null default true,
  sort_order int not null default 0,
  note text,
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table workstreams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  pic pic not null,
  priority int not null default 2 check (priority between 1 and 3),
  color text,
  description text,
  vendor_category_id uuid references vendor_categories (id),
  sort_order int not null default 0,
  archived boolean not null default false,
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table milestones (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind milestone_kind not null,
  date date,
  date_rule text,
  description text,
  done_at timestamptz,
  is_system boolean not null default false,
  remind_tasks boolean not null default true,
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category_id uuid not null references vendor_categories (id),
  status vendor_status not null default 'lead',
  price_low bigint, price_high bigint,
  price_final bigint,                  -- the only price once booked
  instagram text, website text, location text,
  capacity int,
  rating int check (rating between 0 and 5),
  review_gazza review, review_puteri review,
  review_gazza_note text, review_puteri_note text,
  inclusions text, exclusions text,
  exclusions_check jsonb not null default '{"vendor_meals":"belum_tahu","overtime":"belum_tahu","transport":"belum_tahu","parkir":"belum_tahu","access_fee":"belum_tahu","corkage":"belum_tahu","sound_power":"belum_tahu"}',
  terms text,
  labels text[] not null default '{}',
  vault_note_path text,
  decided_on date,
  rejected_reason text,
  source_ref text,
  constraint rejected_needs_reason check (status <> 'ditolak' or rejected_reason is not null),
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  workstream_id uuid not null references workstreams (id),
  title text not null,
  description text,
  pic pic not null,
  pic_note text,
  priority int not null default 2 check (priority between 1 and 3),
  status task_status not null default 'belum',
  start_date date,
  end_date date,
  deadline date,
  deadline_rule text,
  deadline_follows_milestone boolean not null default false,
  milestone_id uuid references milestones (id),
  remind_enabled boolean not null default true,
  remind_offsets int[],
  remind_time time,
  remind_on_start boolean not null default false,
  remind_both boolean not null default false,
  vendor_id uuid references vendors (id),
  sort_order int not null default 0,
  completed_at timestamptz,
  completed_by uuid references profiles (id),
  source_ref text,
  constraint period_order check (start_date is null or end_date is null or end_date >= start_date),
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table guest_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  side guest_side,
  sort_order int not null default 0,
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table guests (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  side guest_side not null,
  relation guest_relation not null,
  group_id uuid references guest_groups (id),
  likelihood guest_likelihood not null default 'mungkin',
  stage guest_stage not null default 'draft',
  pax int not null default 1,
  is_child boolean not null default false,
  partner_of uuid references guests (id) on delete set null,
  vendor_id uuid references vendors (id),
  invite_type invite_type,
  phone text,                         -- the guest's one number
  address text,
  rsvp_at timestamptz,
  notes text,
  source_ref text,
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table vendor_packages (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references vendors (id) on delete cascade,
  name text not null,
  price bigint not null,
  price_unit text not null default 'flat',
  pax_included int,
  extra_pax_price bigint,
  covers text[] not null,             -- the only way to say a category is included
  inclusions text,
  valid_until date,
  notes text,
  needs_check boolean not null default false,
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table scenarios (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  is_active boolean not null default false,
  copied_from uuid references scenarios (id),
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);
create unique index one_active_scenario on scenarios (is_active) where is_active;

create table budget_lines (
  id uuid primary key default gen_random_uuid(),
  scenario_id uuid not null references scenarios (id) on delete cascade,
  category_id uuid not null references vendor_categories (id),
  label text not null,
  vendor_id uuid references vendors (id),
  package_id uuid references vendor_packages (id),
  source line_source not null default 'estimasi',
  amount bigint not null default 0,
  qty numeric not null default 1,
  payer payer not null default 'tbd',
  is_conditional boolean not null default false,
  condition_note text,
  needs_check boolean not null default false,
  notes text,
  sort_order int not null default 0,
  source_ref text,
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  purpose text not null,
  description text,
  kind expense_kind not null default 'pembayaran',
  amount_idr bigint not null,
  currency_used currency,
  amount_original numeric(14,2),
  taken_from person,
  owed_by person,
  repaid_at date,
  vendor_payment_id uuid,             -- fk added below
  category_id uuid references vendor_categories (id),
  proof_attachment_id uuid,
  source_ref text,
  constraint vendor_or_category check (kind <> 'pembayaran' or vendor_payment_id is not null or category_id is not null),
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table vendor_payments (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references vendors (id),
  budget_line_id uuid not null references budget_lines (id),
  kind payment_kind not null,
  label text,
  amount bigint not null,
  due_date date,
  status payment_status not null default 'terjadwal',
  paid_at date,
  paid_from payer,
  expense_id uuid references expenses (id) on delete set null,
  notes text,
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);
alter table expenses add constraint expenses_vendor_payment_fk foreign key (vendor_payment_id) references vendor_payments (id) on delete set null;

create table open_questions (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  impact text,
  impact_amount bigint,
  owner pic not null default 'berdua',
  status question_status not null default 'terbuka',
  answer text,
  answered_on date,
  due_date date,
  related_category_id uuid references vendor_categories (id),
  related_workstream_id uuid references workstreams (id),
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table savings_goals (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  target_amount bigint not null,
  target_date date,
  priority int not null,
  allocation_pct numeric(5,2),
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table savings_deposits (
  id uuid primary key default gen_random_uuid(),
  contributor person not null,
  period_month date not null,
  deposit_date date,
  currency currency not null,
  amount_original numeric(14,2) not null,
  unit_price numeric(14,2),
  amount_idr bigint not null,
  proof_attachment_id uuid,
  notes text,
  source_ref text,
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table contacts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  organization text,
  role_tags text[] not null default '{}',
  phone text,                         -- empty when guest_id is set: the guest's phone is used
  email text, instagram text,
  vendor_id uuid references vendors (id),
  guest_id uuid references guests (id),
  side guest_side,
  is_day_of boolean not null default false,
  notes text,
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table roles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  "group" text not null,
  side guest_side,
  contact_id uuid references contacts (id) on delete set null,
  task_id uuid references tasks (id) on delete set null,
  required boolean not null default true,
  needed_by date,
  always_show boolean not null default false,
  notes text,
  sort_order int not null default 0,
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table reminders (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text,
  remind_at timestamptz not null,
  recipients person[] not null,
  channels reminder_channel[] not null default '{push,inbox}',
  repeat_rule text,
  entity_type text,
  entity_id uuid,
  status reminder_status not null default 'aktif',
  snoozed_until timestamptz,
  source text not null default 'manual',
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table reminder_rules (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  enabled boolean not null default true,
  offsets_days int[] not null,
  send_time time not null default '08:00',
  channels reminder_channel[] not null default '{push,inbox}',
  recipients_mode text not null default 'pic',
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

create table reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  reminder_id uuid references reminders (id) on delete set null,
  recipient person not null,
  channel reminder_channel not null,
  sent_at timestamptz not null default now(),
  read_at timestamptz,
  status text not null,
  error text
);

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles (id) on delete cascade,
  endpoint text not null unique,
  keys jsonb not null,
  device_label text,
  last_success_at timestamptz,
  created_at timestamptz not null default now()
);

create table attachments (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid not null,
  kind text not null check (kind in ('file', 'link')),
  url text,
  bucket text, path text,
  filename text, mime text,
  size_bytes int,
  label text,
  purpose text,
  created_at timestamptz, created_by uuid, updated_at timestamptz, updated_by uuid
);

-- ---------- triggers, RLS, realtime ----------
do $$
declare t text;
begin
  foreach t in array array[
    'settings','vendor_categories','workstreams','milestones','vendors','tasks','guest_groups','guests',
    'vendor_packages','scenarios','budget_lines','expenses','vendor_payments','open_questions','savings_goals',
    'savings_deposits','contacts','roles','reminders','reminder_rules','attachments']
  loop
    execute format('create trigger %I_audit before insert or update on %I for each row execute function touch_audit()', t, t);
    execute format('create trigger %I_log after insert or update or delete on %I for each row execute function log_activity()', t, t);
    execute format('alter table %I enable row level security', t);
    execute format('create policy members_all on %I for all to authenticated using (is_member()) with check (is_member())', t);
    execute format('alter publication supabase_realtime add table %I', t);
  end loop;
end $$;

alter table profiles enable row level security;
create policy members_read on profiles for select to authenticated using (is_member());
create policy own_update on profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

alter table activity_log enable row level security;
create policy members_read on activity_log for select to authenticated using (is_member());
alter publication supabase_realtime add table activity_log;

alter table reminder_deliveries enable row level security;
create policy own_read on reminder_deliveries for select to authenticated
  using (recipient = (select person from profiles where id = auth.uid()));
create policy own_mark_read on reminder_deliveries for update to authenticated
  using (recipient = (select person from profiles where id = auth.uid()));

alter table push_subscriptions enable row level security;
create policy own_all on push_subscriptions for all to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- keep-alive target (P01 §13): returns ok, reads no data
create or replace function health() returns text language sql stable as $$ select 'ok' $$;
grant execute on function health() to anon;
