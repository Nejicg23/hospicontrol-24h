-- ============================================================================
-- HospiControl 24H — Migración 006
-- Guarda el nombre libre del usuario que registró el ingreso (USUARIO DE INGRESO)
-- ============================================================================

alter table public.admissions
  add column if not exists admitted_by_user text not null default '';

notify pgrst, 'reload schema';
