-- ============================================================================
-- HospiControl 24H — Migración 009
-- Tiempos configurables entre cada dosis en public.vaccine_catalog
-- ============================================================================

alter table public.vaccine_catalog
  add column if not exists dose_intervals_days integer[] not null default '{}';

-- Configurar tiempos realistas entre dosis para vacunas multidosis iniciales
update public.vaccine_catalog
set dose_intervals_days = array[30, 150]
where name = 'Hepatitis B' and coalesce(array_length(dose_intervals_days, 1), 0) = 0;

update public.vaccine_catalog
set dose_intervals_days = array[30, 180]
where name = 'Tétanos / Td' and coalesce(array_length(dose_intervals_days, 1), 0) = 0;

update public.vaccine_catalog
set dose_intervals_days = array[60, 120]
where name = 'VPH (Virus Papiloma)' and coalesce(array_length(dose_intervals_days, 1), 0) = 0;

notify pgrst, 'reload schema';
