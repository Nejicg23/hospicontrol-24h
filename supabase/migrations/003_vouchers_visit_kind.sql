-- ============================================================================
-- Migración 003: Unificar Visita Médica dentro de Comprobantes (vouchers)
-- Agrega doctor_name y habilita kind = 'visit' en public.vouchers
-- ============================================================================

alter table public.vouchers
  add column if not exists doctor_name text not null default '';

-- Reemplazar el check constraint de kind para permitir 'visit'
alter table public.vouchers
  drop constraint if exists vouchers_kind_check;

alter table public.vouchers
  add constraint vouchers_kind_check
  check (kind in ('stay', 'consumption', 'visit', 'mixed'));

-- Actualizar vista consolidada para sumar visitas desde vouchers (kind = 'visit')
drop view if exists public.v_patient_billing_summary;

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
  coalesce(sum(case when not v.voided and v.kind in ('stay', 'mixed') then v.amount else 0 end), 0)::numeric(10,2) as stay_total,
  coalesce(sum(case when not v.voided and v.kind = 'consumption' then v.amount else 0 end), 0)::numeric(10,2) as procedures_total,
  coalesce(sum(case when not v.voided and v.kind = 'visit' then v.amount else 0 end), 0)::numeric(10,2) as visits_total,
  coalesce(sum(case when not v.voided then v.amount else 0 end), 0)::numeric(10,2) as grand_total,
  count(v.id) filter (where not v.voided) as voucher_count
from public.admissions a
left join public.beds b on b.id = a.bed_id
left join public.rooms r on r.id = b.room_id
left join public.vouchers v on v.admission_id = a.id
group by a.id, b.code, r.name;
