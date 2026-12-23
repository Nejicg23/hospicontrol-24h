-- ============================================================================
-- HospiControl 24H — Migración 005
-- 1) Tarifa de estancia 24h configurable por habitación (rooms.rate_24h)
-- 2) Apartado CLIENTE de facturación en ingreso (admissions.billing_client_name)
-- 3) Campo independiente # de Historia Clínica (admissions.medical_record_number)
-- ============================================================================

alter table public.rooms
  add column if not exists rate_24h numeric(10, 2) not null default 35.00
  check (rate_24h >= 0);

alter table public.admissions
  add column if not exists billing_client_name text not null default '';

alter table public.admissions
  add column if not exists medical_record_number text not null default '';

-- Actualizar registros previos que no tengan cliente asignado usando el nombre del paciente
update public.admissions
set billing_client_name = patient_name
where billing_client_name = '';

-- Refrescar caché de esquema de PostgREST
notify pgrst, 'reload schema';
