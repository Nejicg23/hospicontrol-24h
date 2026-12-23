-- ============================================================================
-- HospiControl 24H — Migración 011
-- 1) Estructura de modalidades y subcategorías en public.imaging_types
--    (El tarifario privado se carga directamente en Supabase y NO se expone en git)
-- 2) Detalle estructurado multi-concepto en public.vouchers (items jsonb)
--    para registrar varios estudios (TAC, IRM, RX, ECO, Densitometría, etc.)
--    dentro de un mismo comprobante con valores ajustables.
-- ============================================================================

alter table public.imaging_types
  add column if not exists modality text not null default 'OTROS',
  add column if not exists subcategory text not null default '';

create index if not exists idx_imaging_types_modality_name
  on public.imaging_types (modality, name);

alter table public.vouchers
  add column if not exists items jsonb not null default '[]'::jsonb;

notify pgrst, 'reload schema';
