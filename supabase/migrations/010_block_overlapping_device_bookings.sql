-- ============================================================================
-- HospiControl 24H — Migración 010
-- Bloquea a nivel de base de datos el doble agendamiento de un mismo Holter/MAPA
-- cuando los rangos de fecha se solapan en citas activas (agendado / entregado).
-- Usa rango semiabierto [fecha_inicio, max(fecha_devolucion, fecha_inicio + 1))
-- para bloquear el mismo rango/días ocupados permitiendo citas consecutivas al día
-- siguiente de devolución (ej. 24->25 seguido de 25->26).
-- ============================================================================

alter table public.device_bookings
  drop constraint if exists device_bookings_date_order_check;

alter table public.device_bookings
  add constraint device_bookings_date_order_check
  check (return_date >= scheduled_date);

create or replace function public.check_device_booking_overlap()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_new_range daterange;
  v_conflict record;
begin
  if new.device_id is null or new.status not in ('agendado', 'entregado') then
    return new;
  end if;

  -- Serializa reservas simultáneas sobre el mismo equipo
  perform 1 from public.monitoring_devices where id = new.device_id for update;

  v_new_range := daterange(
    new.scheduled_date,
    greatest(new.return_date, (new.scheduled_date + 1)::date),
    '[)'
  );

  select patient_name, scheduled_date, return_date
  into v_conflict
  from public.device_bookings
  where id is distinct from new.id
    and device_id = new.device_id
    and status in ('agendado', 'entregado')
    and daterange(
      scheduled_date,
      greatest(return_date, (scheduled_date + 1)::date),
      '[)'
    ) && v_new_range
  limit 1;

  if found then
    raise exception 'device_bookings_no_overlap_active: El equipo ya está agendado del % al % con %',
      v_conflict.scheduled_date, v_conflict.return_date, v_conflict.patient_name
      using errcode = '23P01';
  end if;

  return new;
end;
$$;

create index if not exists idx_device_bookings_active_device_dates
  on public.device_bookings (device_id, scheduled_date, return_date)
  where status in ('agendado', 'entregado');

drop trigger if exists trg_check_device_booking_overlap on public.device_bookings;
create trigger trg_check_device_booking_overlap
  before insert or update of device_id, scheduled_date, return_date, status
  on public.device_bookings
  for each row
  execute function public.check_device_booking_overlap();

notify pgrst, 'reload schema';
