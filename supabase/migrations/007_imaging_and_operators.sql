-- ============================================================================
-- HospiControl 24H — Migración 007
-- 1) Pestaña/tipo 'imaging' (Imagenología) en comprobantes
-- 2) Catálogo editable por Admin: public.imaging_types
-- 3) Catálogo de usuarios operadores (diminutivo + info interna): public.operators
-- ============================================================================

-- 1. Ampliar tipo de comprobante para incluir 'imaging' (Imagenología)
alter table public.vouchers
  drop constraint if exists vouchers_kind_check;

alter table public.vouchers
  add constraint vouchers_kind_check
  check (kind in ('stay', 'consumption', 'visit', 'imaging', 'mixed'));

-- 2. Catálogo de tipos de factura de Imagenología (administrable por Admin)
create table if not exists public.imaging_types (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  default_price numeric(10, 2) not null default 0 check (default_price >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_imaging_types_name on public.imaging_types (name);
alter table public.imaging_types enable row level security;

drop policy if exists "active_staff_select_imaging_types" on public.imaging_types;
create policy "active_staff_select_imaging_types" on public.imaging_types
  for select to authenticated
  using (
    exists (
      select 1 from public.staff_profiles sp
      where sp.user_id = (select auth.uid()) and sp.is_active
    )
  );

drop policy if exists "active_staff_insert_imaging_types" on public.imaging_types;
create policy "active_staff_insert_imaging_types" on public.imaging_types
  for insert to authenticated
  with check (
    exists (
      select 1 from public.staff_profiles sp
      where sp.user_id = (select auth.uid()) and sp.is_active
    )
  );

drop policy if exists "active_staff_update_imaging_types" on public.imaging_types;
create policy "active_staff_update_imaging_types" on public.imaging_types
  for update to authenticated
  using (
    exists (
      select 1 from public.staff_profiles sp
      where sp.user_id = (select auth.uid()) and sp.is_active
    )
  )
  with check (
    exists (
      select 1 from public.staff_profiles sp
      where sp.user_id = (select auth.uid()) and sp.is_active
    )
  );

drop policy if exists "active_staff_delete_imaging_types" on public.imaging_types;
create policy "active_staff_delete_imaging_types" on public.imaging_types
  for delete to authenticated
  using (
    exists (
      select 1 from public.staff_profiles sp
      where sp.user_id = (select auth.uid()) and sp.is_active
    )
  );

-- 3. Catálogo de usuarios operadores que ingresan comprobantes (solo diminutivo visible en formularios)
create table if not exists public.operators (
  id uuid primary key default gen_random_uuid(),
  tula_code integer,
  username text not null unique,
  full_name text not null default '',
  location text not null default '',
  area text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_operators_username on public.operators (username);
alter table public.operators enable row level security;

drop policy if exists "active_staff_select_operators" on public.operators;
create policy "active_staff_select_operators" on public.operators
  for select to authenticated
  using (
    exists (
      select 1 from public.staff_profiles sp
      where sp.user_id = (select auth.uid()) and sp.is_active
    )
  );

drop policy if exists "active_staff_insert_operators" on public.operators;
create policy "active_staff_insert_operators" on public.operators
  for insert to authenticated
  with check (
    exists (
      select 1 from public.staff_profiles sp
      where sp.user_id = (select auth.uid()) and sp.is_active
    )
  );

drop policy if exists "active_staff_update_operators" on public.operators;
create policy "active_staff_update_operators" on public.operators
  for update to authenticated
  using (
    exists (
      select 1 from public.staff_profiles sp
      where sp.user_id = (select auth.uid()) and sp.is_active
    )
  )
  with check (
    exists (
      select 1 from public.staff_profiles sp
      where sp.user_id = (select auth.uid()) and sp.is_active
    )
  );

drop policy if exists "active_staff_delete_operators" on public.operators;
create policy "active_staff_delete_operators" on public.operators
  for delete to authenticated
  using (
    exists (
      select 1 from public.staff_profiles sp
      where sp.user_id = (select auth.uid()) and sp.is_active
    )
  );

-- 4. Permisos explícitos para rol authenticated
grant select, insert, update, delete on table public.imaging_types to authenticated;
grant select, insert, update, delete on table public.operators to authenticated;

-- 5. Los catálogos privados (tarifario de imagenología y usuarios operadores)
--    se cargan y administran directamente en la base de datos privada de Supabase
--    para no exponer datos internos de la empresa en el repositorio de código.

-- 7. Agregar a publicación Realtime si no están ya incluidas
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'imaging_types'
  ) then
    alter publication supabase_realtime add table public.imaging_types;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'operators'
  ) then
    alter publication supabase_realtime add table public.operators;
  end if;
end $$;

-- 8. Actualizar vista resumen para contemplar Imagenología
drop view if exists public.v_patient_billing_summary;
create view public.v_patient_billing_summary
with (security_invoker = true) as
select
  a.id as admission_id,
  a.patient_name,
  a.document_id,
  a.diagnosis,
  a.admitting_doctor,
  a.attending_doctor,
  a.admitted_at,
  a.paid_until,
  a.stay_blocks_paid,
  a.status,
  r.name as room_name,
  b.code as bed_code,
  coalesce(sum(v.amount) filter (where not v.voided and v.kind in ('stay', 'mixed')), 0)::numeric(10, 2) as stay_total,
  coalesce(sum(v.amount) filter (where not v.voided and v.kind = 'consumption'), 0)::numeric(10, 2) as consumption_total,
  coalesce(sum(v.amount) filter (where not v.voided and v.kind = 'visit'), 0)::numeric(10, 2) as visits_total,
  coalesce(sum(v.amount) filter (where not v.voided and v.kind = 'imaging'), 0)::numeric(10, 2) as imaging_total,
  coalesce(sum(v.amount) filter (where not v.voided), 0)::numeric(10, 2) as grand_total
from public.admissions a
left join public.beds b on b.id = a.bed_id
left join public.rooms r on r.id = b.room_id
left join public.vouchers v on v.admission_id = a.id
group by a.id, r.name, b.code;

grant select on public.v_patient_billing_summary to authenticated;

notify pgrst, 'reload schema';
