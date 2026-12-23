-- ============================================================================
-- HospiControl 24H — Migración 008
-- 1) Dashboard de Agendamiento de Holters y MAPAs (préstamo 1 día + factura)
-- 2) Módulo de Asignación de Vacunas (catálogo configurable, dosis, fechas + factura)
-- ============================================================================

-- 1. Catálogo de dispositivos Holter y MAPA
create table if not exists public.monitoring_devices (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  device_type text not null check (device_type in ('holter', 'mapa')),
  default_price numeric(10, 2) not null default 50.00 check (default_price >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_monitoring_devices_type on public.monitoring_devices (device_type, code);
alter table public.monitoring_devices enable row level security;

-- 2. Agenda de préstamos de Holter / MAPA (1 día con factura contable)
create table if not exists public.device_bookings (
  id uuid primary key default gen_random_uuid(),
  device_id uuid references public.monitoring_devices(id) on delete set null,
  device_code text not null default '',
  device_name text not null default '',
  device_type text not null check (device_type in ('holter', 'mapa')),
  patient_name text not null,
  document_id text not null default '',
  phone text not null default '',
  requesting_doctor text not null default '',
  scheduled_date date not null,
  scheduled_time text not null default '08:00',
  return_date date not null,
  status text not null default 'agendado' check (status in ('agendado', 'entregado', 'devuelto', 'cancelado')),
  receipt_number text not null,
  amount numeric(10, 2) not null default 0 check (amount >= 0),
  recorded_by_name text not null,
  notes text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_device_bookings_date on public.device_bookings (scheduled_date desc, scheduled_time asc);
create index if not exists idx_device_bookings_device_date on public.device_bookings (device_id, scheduled_date);
create index if not exists idx_device_bookings_status on public.device_bookings (status);
alter table public.device_bookings enable row level security;

-- 3. Catálogo configurable de vacunas (dosis totales, intervalo sugerido y valor)
create table if not exists public.vaccine_catalog (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  default_doses integer not null default 1 check (default_doses >= 1 and default_doses <= 10),
  dose_interval_days integer not null default 30 check (dose_interval_days >= 0 and dose_interval_days <= 3650),
  default_price numeric(10, 2) not null default 0 check (default_price >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_vaccine_catalog_name on public.vaccine_catalog (name);
alter table public.vaccine_catalog enable row level security;

-- 4. Asignaciones y aplicaciones de vacunas (fechas de atención, dosis y factura contable)
create table if not exists public.vaccine_assignments (
  id uuid primary key default gen_random_uuid(),
  vaccine_id uuid references public.vaccine_catalog(id) on delete set null,
  vaccine_name text not null,
  patient_name text not null,
  document_id text not null default '',
  phone text not null default '',
  dose_number integer not null default 1 check (dose_number >= 1 and dose_number <= 10),
  total_doses integer not null default 1 check (total_doses >= 1 and total_doses <= 10),
  scheduled_date date not null,
  scheduled_time text not null default '09:00',
  next_dose_date date,
  status text not null default 'agendada' check (status in ('agendada', 'aplicada', 'cancelada')),
  lot_number text not null default '',
  receipt_number text not null,
  amount numeric(10, 2) not null default 0 check (amount >= 0),
  recorded_by_name text not null,
  notes text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_vaccine_assignments_date on public.vaccine_assignments (scheduled_date desc, scheduled_time asc);
create index if not exists idx_vaccine_assignments_patient on public.vaccine_assignments (patient_name);
create index if not exists idx_vaccine_assignments_status on public.vaccine_assignments (status);
alter table public.vaccine_assignments enable row level security;

-- ============================================================================
-- Políticas RLS (personal autenticado activo) + GRANTS
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array['monitoring_devices', 'device_bookings', 'vaccine_catalog', 'vaccine_assignments']
  loop
    execute format('drop policy if exists "active_staff_select_%1$s" on public.%1$s', tbl);
    execute format(
      'create policy "active_staff_select_%1$s" on public.%1$s for select to authenticated using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active))',
      tbl
    );

    execute format('drop policy if exists "active_staff_insert_%1$s" on public.%1$s', tbl);
    execute format(
      'create policy "active_staff_insert_%1$s" on public.%1$s for insert to authenticated with check (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active))',
      tbl
    );

    execute format('drop policy if exists "active_staff_update_%1$s" on public.%1$s', tbl);
    execute format(
      'create policy "active_staff_update_%1$s" on public.%1$s for update to authenticated using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active)) with check (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active))',
      tbl
    );

    execute format('drop policy if exists "active_staff_delete_%1$s" on public.%1$s', tbl);
    execute format(
      'create policy "active_staff_delete_%1$s" on public.%1$s for delete to authenticated using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active))',
      tbl
    );

    execute format('grant select, insert, update, delete on table public.%1$s to authenticated', tbl);
  end loop;
end $$;

-- ============================================================================
-- Semillas iniciales (equipos y catálogo de vacunas configurables)
-- ============================================================================
insert into public.monitoring_devices (code, name, device_type, default_price) values
  ('HOLTER-01', 'Holter ECG #1', 'holter', 60.00),
  ('HOLTER-02', 'Holter ECG #2', 'holter', 60.00),
  ('MAPA-01', 'MAPA Presión #1', 'mapa', 45.00),
  ('MAPA-02', 'MAPA Presión #2', 'mapa', 45.00)
on conflict (code) do nothing;

insert into public.vaccine_catalog (name, default_doses, dose_interval_days, default_price) values
  ('Influenza Estacional', 1, 365, 25.00),
  ('Hepatitis B', 3, 30, 30.00),
  ('Tétanos / Td', 3, 30, 20.00),
  ('VPH (Virus Papiloma)', 3, 60, 120.00),
  ('Neumococo 13V / 23V', 1, 365, 65.00),
  ('Fiebre Amarilla', 1, 0, 35.00)
on conflict (name) do nothing;

-- Agregar a publicación Realtime
do $$
declare
  tbl text;
begin
  foreach tbl in array array['monitoring_devices', 'device_bookings', 'vaccine_catalog', 'vaccine_assignments']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
