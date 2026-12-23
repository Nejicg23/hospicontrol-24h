-- ============================================================================
-- Migración 002: Catálogo de Médicos, Médico de Ingreso y Estancia Flexible (12h / 24h / manual)
-- ============================================================================

-- 1. Catálogo persistente de médicos (se alimenta automáticamente al ingresar pacientes o visitas)
create table if not exists public.doctors (
  id uuid primary key default gen_random_uuid(),
  full_name text not null unique,
  specialty text not null default 'Medicina General',
  default_visit_fee numeric(10, 2) not null default 25.00 check (default_visit_fee >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_doctors_full_name on public.doctors (full_name);
alter table public.doctors enable row level security;

create policy "active_staff_select_doctors" on public.doctors
  for select to authenticated
  using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

create policy "active_staff_insert_doctors" on public.doctors
  for insert to authenticated
  with check (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

create policy "active_staff_update_doctors" on public.doctors
  for update to authenticated
  using (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active))
  with check (exists (select 1 from public.staff_profiles sp where sp.user_id = (select auth.uid()) and sp.is_active));

-- 2. Agregar médico de ingreso en admissions y soportar medios días (numeric para 0.5 = 12h)
alter table public.admissions
  add column if not exists admitting_doctor text not null default '';

-- Actualizar vista dependiente antes de ampliar stay_blocks_paid a numeric(6,2)
drop view if exists public.v_patient_billing_summary;

alter table public.admissions
  alter column stay_blocks_paid type numeric(6, 2) using stay_blocks_paid::numeric(6, 2);

alter table public.vouchers
  alter column hours_added type numeric(6, 2) using hours_added::numeric(6, 2);

create or replace view public.v_patient_billing_summary
with (security_invoker = true) as
select
  a.id as admission_id,
  b.code as bed_code,
  r.name as room_name,
  a.patient_name,
  a.document_id,
  a.diagnosis,
  a.admitting_doctor,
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

-- 3. Habilitar Realtime para doctors
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'doctors'
  ) then
    alter publication supabase_realtime add table public.doctors;
  end if;
end
$$;

-- 4. Semilla inicial de médicos
insert into public.doctors (full_name, specialty, default_visit_fee) values
  ('Dr. Javier Solís', 'Medicina Interna', 25.00),
  ('Dra. Patricia Zambrano', 'Cirugía General', 30.00),
  ('Dr. Andrés Cedeño', 'Neumología / Emergencia', 30.00),
  ('Dra. Lucía Ortega', 'Medicina Interna', 25.00)
on conflict (full_name) do nothing;
