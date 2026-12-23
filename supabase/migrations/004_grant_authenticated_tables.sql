-- ============================================================================
-- Migración 004: Conceder permisos explícitos al rol authenticated en public
-- Requerido por la Data API de Supabase cuando las tablas se crean vía SQL.
-- Todas las tablas mantienen RLS activo y restringido a staff_profiles activos.
-- ============================================================================

grant usage on schema public to authenticated;

grant select, insert, update, delete on table
  public.staff_profiles,
  public.doctors,
  public.rooms,
  public.beds,
  public.admissions,
  public.vouchers,
  public.clinical_notes,
  public.daily_visits
to authenticated;

grant select on table public.v_patient_billing_summary to authenticated;
