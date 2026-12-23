-- ============================================================================
-- HospiControl 24H — Esquema Inicial para Supabase / PostgreSQL 17
-- Gestión de pacientes hospitalizados por tarifa de 24 horas, ficha médica,
-- comprobantes de estadía/consumo y reportes en formato Excel.
-- ============================================================================

-- 1. Perfil de personal hospitalario autorizado (para RLS basado en pertenencia real)
create table if not exists public.staff_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null default 'enfermeria' check (role in ('admin', 'medico', 'enfermeria', 'recepcion')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.staff_profiles enable row level security;

-- Helper SECURITY INVOKER-safe check via RLS-protected staff_profiles lookup
-- Nota: usa subquery en políticas para evitar acceso abierto a todos los authenticated sin perfil activo.

-- 2. Habitaciones (mapa configurable fiel al croquis: ala izquierda y ala derecha)
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  wing text not null check (wing in ('left', 'right')),
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_rooms_wing_order on public.rooms (wing, display_order);
alter table public.rooms enable row level security;

-- 3. Camas dentro de cada habitación
create table if not exists public.beds (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  code text not null unique,
  label text not null,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_beds_room_id on public.beds (room_id, display_order);
alter table public.beds enable row level security;

-- 4. Ingresos hospitalarios + Ficha médica intuitiva + Reloj de 24 horas
create table if not exists public.admissions (
  id uuid primary key default gen_random_uuid(),
  bed_id uuid references public.beds(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'discharged')),
  patient_name text not null,
  document_id text not null default '',
  age integer check (age is null or (age >= 0 and age <= 130)),
  sex text not null default 'M' check (sex in ('M', 'F', 'Otro')),
  blood_type text not null default 'O+',
  allergies text[] not null default '{}',
  diagnosis text not null,
  attending_doctor text not null,
  medications text not null default '',
  emergency_contact_name text not null default '',
  emergency_contact_phone text not null default '',
  vitals jsonb not null default '{}'::jsonb,
  admitted_at timestamptz not null default now(),
  paid_until timestamptz not null,
  stay_blocks_paid integer not null default 1 check (stay_blocks_paid >= 0),
  block_rate numeric(10, 2) not null default 35.00 check (block_rate >= 0),
  discharged_at timestamptz,
  discharge_report jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Garantiza máximo 1 paciente activo por cama
create unique index if not exists idx_admissions_unique_active_bed
  on public.admissions (bed_id)
  where status = 'active' and bed_id is not null;

create index if not exists idx_admissions_status_paid_until
  on public.admissions (status, paid_until asc);

create index if not exists idx_admissions_bed_id
  on public.admissions (bed_id);

alter table public.admissions enable row level security;

-- 5. Comprobantes de pago de estadía (+24h) y consumos médicos
create table if not exists public.vouchers (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null,
  admission_id uuid not null references public.admissions(id) on delete cascade,
  patient_name text not null,
  kind text not null check (kind in ('stay', 'consumption', 'mixed')),
  description text not null,
  amount numeric(10, 2) not null check (amount >= 0),
  hours_added integer not null default 0 check (hours_added >= 0),
  recorded_by_name text not null,
  recorded_by_user_id uuid references auth.users(id) on delete set null,
  shift text not null check (shift in ('Mañana', 'Tarde', 'Noche')),
  voided boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_vouchers_admission_created
  on public.vouchers (admission_id, created_at desc);

create index if not exists idx_vouchers_shift_created
  on public.vouchers (shift, created_at desc);

create index if not exists idx_vouchers_receipt_number
  on public.vouchers (receipt_number);

alter table public.vouchers enable row level security;

-- 6. Notas clínicas de evolución en la ficha del paciente
create table if not exists public.clinical_notes (
  id uuid primary key default gen_random_uuid(),
  admission_id uuid not null references public.admissions(id) on delete cascade,
  author_name text not null,
  author_role text not null default 'Enfermería',
  note text not null,
  vitals_snapshot jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_clinical_notes_admission_created
  on public.clinical_notes (admission_id, created_at desc);

alter table public.clinical_notes enable row level security;

-- 6b. Facturación de visitas médicas diarias
create table if not exists public.daily_visits (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null,
  admission_id uuid not null references public.admissions(id) on delete cascade,
  patient_name text not null,
  room_name text not null default '',
  bed_code text not null default '',
  visit_date date not null default current_date,
  visit_type text not null default 'Visita Médica Diaria',
  doctor_name text not null,
  fee numeric(10, 2) not null default 25.00 check (fee >= 0),
  payment_status text not null default 'pagada' check (payment_status in ('pagada', 'pendiente')),
  notes text not null default '',
  recorded_by_name text not null,
  recorded_by_user_id uuid references auth.users(id) on delete set null,
  shift text not null check (shift in ('Mañana', 'Tarde', 'Noche')),
  voided boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_daily_visits_date_created
  on public.daily_visits (visit_date desc, created_at desc);

create index if not exists idx_daily_visits_admission
  on public.daily_visits (admission_id, visit_date desc);

alter table public.daily_visits enable row level security;

-- 7. Trigger de updated_at en admissions (SECURITY INVOKER, search_path seguro)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_admissions_updated_at on public.admissions;
create trigger trg_admissions_updated_at
  before update on public.admissions
  for each row execute function public.set_updated_at();

-- 8. Vista de resumen financiero por paciente (WITH security_invoker = true para respetar RLS)
create or replace view public.v_patient_billing_summary
with (security_invoker = true) as
select
  a.id as admission_id,
  b.code as bed_code,
  r.name as room_name,
  a.patient_name,
  a.document_id,
  a.diagnosis,
  a.attending_doctor,
  a.status,
  a.admitted_at,
  a.paid_until,
  a.stay_blocks_paid,
  coalesce(v_agg.stay_total, 0)::numeric(10,2) as stay_total,
  coalesce(v_agg.consumption_total, 0)::numeric(10,2) as consumption_total,
  coalesce(vis_agg.visits_total, 0)::numeric(10,2) as visits_total,
  (coalesce(v_agg.stay_total, 0) + coalesce(v_agg.consumption_total, 0) + coalesce(vis_agg.visits_total, 0))::numeric(10,2) as grand_total,
  coalesce(v_agg.voucher_count, 0) as voucher_count,
  coalesce(vis_agg.visit_count, 0) as visit_count
from public.admissions a
left join public.beds b on b.id = a.bed_id
left join public.rooms r on r.id = b.room_id
left join lateral (
  select
    sum(case when v.kind in ('stay', 'mixed') then v.amount else 0 end) as stay_total,
    sum(case when v.kind = 'consumption' then v.amount else 0 end) as consumption_total,
    count(*) as voucher_count
  from public.vouchers v
  where v.admission_id = a.id and not v.voided
) v_agg on true
left join lateral (
  select
    sum(dv.fee) as visits_total,
    count(*) as visit_count
  from public.daily_visits dv
  where dv.admission_id = a.id and not dv.voided
) vis_agg on true;

-- 9. Políticas RLS (usando TO authenticated + verificación en staff_profiles activos)
-- staff_profiles: cada usuario puede leer e inicializar su propio perfil activo
create policy "staff_read_own_profile" on public.staff_profiles
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "staff_insert_own_profile" on public.staff_profiles
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "staff_update_own_profile" on public.staff_profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- rooms
create policy "active_staff_select_rooms" on public.rooms
  for select to authenticated
  using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

create policy "active_staff_insert_rooms" on public.rooms
  for insert to authenticated
  with check (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

create policy "active_staff_update_rooms" on public.rooms
  for update to authenticated
  using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active))
  with check (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

create policy "active_staff_delete_rooms" on public.rooms
  for delete to authenticated
  using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

-- beds
create policy "active_staff_select_beds" on public.beds
  for select to authenticated
  using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

create policy "active_staff_insert_beds" on public.beds
  for insert to authenticated
  with check (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

create policy "active_staff_update_beds" on public.beds
  for update to authenticated
  using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active))
  with check (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

create policy "active_staff_delete_beds" on public.beds
  for delete to authenticated
  using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

-- admissions
create policy "active_staff_select_admissions" on public.admissions
  for select to authenticated
  using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

create policy "active_staff_insert_admissions" on public.admissions
  for insert to authenticated
  with check (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

create policy "active_staff_update_admissions" on public.admissions
  for update to authenticated
  using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active))
  with check (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

-- vouchers
create policy "active_staff_select_vouchers" on public.vouchers
  for select to authenticated
  using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

create policy "active_staff_insert_vouchers" on public.vouchers
  for insert to authenticated
  with check (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

create policy "active_staff_update_vouchers" on public.vouchers
  for update to authenticated
  using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active))
  with check (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

-- clinical_notes
create policy "active_staff_select_notes" on public.clinical_notes
  for select to authenticated
  using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

create policy "active_staff_insert_notes" on public.clinical_notes
  for insert to authenticated
  with check (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

-- daily_visits
create policy "active_staff_select_visits" on public.daily_visits
  for select to authenticated
  using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

create policy "active_staff_insert_visits" on public.daily_visits
  for insert to authenticated
  with check (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

create policy "active_staff_update_visits" on public.daily_visits
  for update to authenticated
  using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active))
  with check (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

-- 10. Semilla inicial fiel al plano del croquis (6 habitaciones, 9 camas)
insert into public.rooms (code, name, wing, display_order) values
  ('HAB-101', 'Habitación 101', 'left', 1),
  ('HAB-102', 'Habitación 102', 'left', 2),
  ('HAB-103', 'Habitación 103', 'left', 3),
  ('HAB-201', 'Habitación 201', 'right', 1),
  ('HAB-202', 'Habitación 202', 'right', 2),
  ('HAB-203', 'Habitación 203', 'right', 3)
on conflict (code) do nothing;

insert into public.beds (room_id, code, label, display_order)
select r.id, b.code, b.label, b.ord
from (values
  ('HAB-101', '101-A', 'Cama A', 1),
  ('HAB-101', '101-B', 'Cama B', 2),
  ('HAB-102', '102-A', 'Cama A', 1),
  ('HAB-102', '102-B', 'Cama B', 2),
  ('HAB-102', '102-C', 'Cama C', 3),
  ('HAB-103', '103-A', 'Cama A', 1),
  ('HAB-201', '201-A', 'Cama A', 1),
  ('HAB-202', '202-A', 'Cama A', 1),
  ('HAB-203', '203-A', 'Cama A', 1)
) as b(room_code, code, label, ord)
join public.rooms r on r.code = b.room_code
on conflict (code) do nothing;

-- 11. Habilitar Realtime de forma idempotente para sincronización entre dispositivos
do $$
declare
  tbl text;
begin
  foreach tbl in array array['rooms', 'beds', 'admissions', 'vouchers', 'daily_visits', 'clinical_notes']
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end
$$;
