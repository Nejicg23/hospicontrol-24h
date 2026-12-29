-- ============================================================================
-- HospiControl 24H — Migración 012 (Rama: nueva-implementacion)
-- 1) Roles y privilegios granulares por usuario en public.operators:
--    - Roles base: 'admin' (control total), 'caja', 'enfermeria'
--    - Privilegios personalizables por usuario en permissions (jsonb)
--    - PIN de acceso opcional (hash SHA-256 en access_pin_hash)
-- 2) Nueva función: Órdenes a Pagar (public.payment_orders)
--    - Enfermería genera órdenes de cobro; Caja las recibe en vivo y las cobra
--      convirtiéndolas en comprobantes oficiales.
-- ============================================================================

-- 1. Ampliar public.operators con rol, privilegios granulares y PIN hash opcional
alter table public.operators
  add column if not exists role text not null default 'caja',
  add column if not exists permissions jsonb not null default '{}'::jsonb,
  add column if not exists access_pin_hash text not null default '';

alter table public.operators
  drop constraint if exists operators_role_check;

alter table public.operators
  add constraint operators_role_check
  check (role in ('admin', 'caja', 'enfermeria'));

create index if not exists idx_operators_role on public.operators (role);

-- 2. Nueva tabla: Órdenes a Pagar (Enfermería -> Caja)
create table if not exists public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null,
  admission_id uuid references public.admissions(id) on delete set null,
  patient_name text not null,
  bed_code text not null default '',
  category text not null check (
    category in ('stay', 'consumption', 'visit', 'imaging', 'holter', 'vaccine', 'mixed')
  ),
  description text not null,
  items jsonb not null default '[]'::jsonb,
  estimated_amount numeric(10, 2) not null default 0 check (estimated_amount >= 0),
  hours_requested numeric(6, 2) not null default 0 check (hours_requested >= 0),
  doctor_name text not null default '',
  priority text not null default 'normal' check (priority in ('normal', 'urgente')),
  status text not null default 'pendiente' check (status in ('pendiente', 'pagada', 'cancelada')),
  requested_by_name text not null,
  paid_by_name text not null default '',
  receipt_number text not null default '',
  voucher_id uuid references public.vouchers(id) on delete set null,
  notes text not null default '',
  paid_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payment_orders_status_created
  on public.payment_orders (status, created_at desc);

create index if not exists idx_payment_orders_admission_id
  on public.payment_orders (admission_id);

alter table public.payment_orders enable row level security;

drop policy if exists "active_staff_select_payment_orders" on public.payment_orders;
create policy "active_staff_select_payment_orders" on public.payment_orders
  for select to authenticated
  using (
    exists (
      select 1 from public.staff_profiles sp
      where sp.user_id = (select auth.uid()) and sp.is_active
    )
  );

drop policy if exists "active_staff_insert_payment_orders" on public.payment_orders;
create policy "active_staff_insert_payment_orders" on public.payment_orders
  for insert to authenticated
  with check (
    exists (
      select 1 from public.staff_profiles sp
      where sp.user_id = (select auth.uid()) and sp.is_active
    )
  );

drop policy if exists "active_staff_update_payment_orders" on public.payment_orders;
create policy "active_staff_update_payment_orders" on public.payment_orders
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

drop policy if exists "active_staff_delete_payment_orders" on public.payment_orders;
create policy "active_staff_delete_payment_orders" on public.payment_orders
  for delete to authenticated
  using (
    exists (
      select 1 from public.staff_profiles sp
      where sp.user_id = (select auth.uid()) and sp.is_active
    )
  );

grant select, insert, update, delete on table public.payment_orders to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'payment_orders'
  ) then
    alter publication supabase_realtime add table public.payment_orders;
  end if;
end $$;

notify pgrst, 'reload schema';
