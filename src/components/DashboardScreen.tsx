"use client";

import { useMemo } from "react";
import {
  BedDouble,
  ClipboardList,
  Clock,
  FilePlus2,
  Plus,
  Printer,
  Receipt,
  Settings2,
  UserPlus,
} from "lucide-react";
import type { Admission, Bed, Room } from "@/types/hospital";
import {
  formatMoney,
  getElapsedStay,
  getPendingStayAccruals,
  getRemainingTime,
} from "@/lib/time";

interface DashboardScreenProps {
  rooms: Room[];
  beds: Bed[];
  activeAdmissionsByBed: Map<string, Admission>;
  nowMs: number;
  pendingOrdersCount: number;
  canAdmitPatient: boolean;
  canCreateVoucher: boolean;
  canCreatePaymentOrder: boolean;
  canManageRooms: boolean;
  onSelectAdmission: (admissionId: string) => void;
  onOpenVoucherModal: (preselectedAdmissionId?: string) => void;
  onOpenQuickStayPay: (admissionId: string) => void;
  onPrintPendingStayA5: (admissionId: string) => void;
  onOpenPaymentOrders: () => void;
  onOpenAdmissionForBed: (bedId?: string) => void;
  onOpenFloorConfig: () => void;
}

export function DashboardScreen({
  rooms,
  beds,
  activeAdmissionsByBed,
  nowMs,
  pendingOrdersCount,
  canAdmitPatient,
  canCreateVoucher,
  canCreatePaymentOrder,
  canManageRooms,
  onSelectAdmission,
  onOpenVoucherModal,
  onOpenQuickStayPay,
  onPrintPendingStayA5,
  onOpenPaymentOrders,
  onOpenAdmissionForBed,
  onOpenFloorConfig,
}: DashboardScreenProps) {
  const leftRooms = useMemo(
    () => rooms.filter((r) => r.wing === "left").sort((a, b) => a.displayOrder - b.displayOrder),
    [rooms]
  );

  const rightRooms = useMemo(
    () => rooms.filter((r) => r.wing === "right").sort((a, b) => a.displayOrder - b.displayOrder),
    [rooms]
  );

  const bedsByRoom = useMemo(() => {
    const map = new Map<string, Bed[]>();
    for (const bed of beds) {
      if (!bed.isActive) continue;
      const list = map.get(bed.roomId) ?? [];
      list.push(bed);
      map.set(bed.roomId, list);
    }
    for (const [, list] of map) {
      list.sort((a, b) => a.displayOrder - b.displayOrder);
    }
    return map;
  }, [beds]);

  const stayBacklog = useMemo(() => {
    let totalBlocks = 0;
    let totalAmount = 0;
    let patientsCount = 0;
    for (const adm of activeAdmissionsByBed.values()) {
      const acc = getPendingStayAccruals(
        { status: adm.status, paidUntil: adm.paidUntil, blockRate: adm.blockRate },
        nowMs
      );
      if (acc.pendingCount > 0) {
        totalBlocks += acc.pendingCount;
        totalAmount += acc.pendingAmount;
        patientsCount += 1;
      }
    }
    return {
      totalBlocks,
      totalAmount: Number(totalAmount.toFixed(2)),
      patientsCount,
    };
  }, [activeAdmissionsByBed, nowMs]);

  const renderRoomCard = (room: Room) => {
    const roomBeds = bedsByRoom.get(room.id) ?? [];

    return (
      <div
        key={room.id}
        className="overflow-hidden rounded-2xl border border-slate-200/90 bg-brand-white shadow-xs transition hover:shadow-sm"
      >
        <div className="flex items-center justify-between border-b border-brand-gold-border/60 bg-brand-neutral px-4 py-2.5">
          <span className="flex items-center gap-2 font-heading text-xs font-bold uppercase tracking-wider text-brand-navy">
            <BedDouble className="h-4 w-4 text-brand-gold-dark" />
            {room.name}
          </span>
          <span className="rounded-full border border-brand-navy-border bg-brand-white px-2 py-0.5 text-[11px] font-semibold text-brand-navy">
            {roomBeds.filter((b) => activeAdmissionsByBed.has(b.id)).length}/{roomBeds.length}
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {roomBeds.map((bed) => {
            const adm = activeAdmissionsByBed.get(bed.id);

            if (!adm) {
              return (
                <button
                  key={bed.id}
                  type="button"
                  disabled={!canAdmitPatient}
                  onClick={() => canAdmitPatient && onOpenAdmissionForBed(bed.id)}
                  className="group flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition hover:bg-brand-navy-soft/70 disabled:cursor-default disabled:hover:bg-transparent"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-md border border-dashed border-slate-300 bg-brand-neutral px-2 py-0.5 text-[11px] font-semibold text-slate-500 group-hover:border-brand-cyan group-hover:bg-brand-cyan-soft group-hover:text-brand-navy">
                      {bed.code}
                    </span>
                    <span className="text-xs font-medium text-slate-400 group-hover:text-brand-navy">
                      {canAdmitPatient ? "Disponible — asignar paciente" : "Disponible"}
                    </span>
                  </div>
                  {canAdmitPatient && (
                    <Plus className="h-4 w-4 text-slate-300 group-hover:text-brand-cyan" />
                  )}
                </button>
              );
            }

            const rem = getRemainingTime(adm.paidUntil, nowMs);
            const elapsed = getElapsedStay(adm.admittedAt, nowMs);
            const accrual = getPendingStayAccruals(
              { status: adm.status, paidUntil: adm.paidUntil, blockRate: adm.blockRate },
              nowMs
            );
            const pillClasses = rem.isOverdue
              ? "border border-brand-burgundy bg-brand-burgundy text-white"
              : rem.urgency === "warning"
                ? "border border-brand-gold bg-brand-gold-soft text-brand-gold-dark ring-1 ring-brand-gold/40"
                : "border border-emerald-200 bg-emerald-50 text-emerald-800";

            return (
              <div
                key={bed.id}
                className={`flex items-center justify-between gap-2 px-4 py-3 transition ${
                  rem.isOverdue
                    ? "bg-brand-burgundy-soft/50 hover:bg-brand-burgundy-soft/80"
                    : "hover:bg-brand-neutral/60"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectAdmission(adm.id)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <span className="shrink-0 rounded-md bg-brand-navy-soft px-2 py-0.5 text-[11px] font-bold text-brand-navy ring-1 ring-brand-navy-border">
                    {bed.code}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800 hover:text-brand-navy lg:text-[15px]">
                      {adm.patientName}
                    </p>
                    <p className="tabular-clock truncate text-[11px] font-medium text-slate-500">
                      Estancia: {elapsed.formatted}
                    </p>
                    {accrual.pendingCount > 0 && (
                      <p className="mt-0.5 inline-flex items-center gap-1 rounded-md border border-brand-gold-border bg-brand-gold-soft px-1.5 py-0.5 text-[10px] font-bold text-brand-burgundy">
                        <Clock className="h-3 w-3 shrink-0 text-brand-gold-dark" />
                        <span>
                          {accrual.pendingCount} est. pend. · {formatMoney(accrual.pendingAmount)}
                        </span>
                      </p>
                    )}
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      accrual.pendingCount > 0 && canCreateVoucher
                        ? onOpenQuickStayPay(adm.id)
                        : onSelectAdmission(adm.id)
                    }
                    title={
                      accrual.pendingCount > 0 && canCreateVoucher
                        ? `Cobrar ${accrual.pendingCount} estadía(s) acumulada(s) (${formatMoney(accrual.pendingAmount)})`
                        : `Saldo: ${rem.formatted} · Estancia: ${elapsed.formattedLong}`
                    }
                    className={`tabular-clock whitespace-nowrap rounded-full px-2.5 py-1.5 text-center text-xs font-bold transition active:scale-95 lg:text-[13px] ${pillClasses}`}
                  >
                    {rem.formatted}
                  </button>
                  {accrual.pendingCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onPrintPendingStayA5(adm.id)}
                      title="Imprimir orden de pago de estadías acumuladas (A5)"
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-brand-gold-border bg-brand-gold-soft text-brand-burgundy transition hover:bg-brand-burgundy hover:text-white"
                    >
                      <Printer className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {canCreateVoucher && (
                    <button
                      type="button"
                      onClick={() => onOpenVoucherModal(adm.id)}
                      title="Ingresar comprobante"
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-brand-cyan-border bg-brand-cyan-soft text-brand-navy transition hover:bg-brand-cyan hover:text-white"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-3xl border border-slate-200 bg-brand-neutral/70 p-4 sm:p-6 lg:p-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-7">
        {/* ALA IZQUIERDA */}
        <div className="space-y-3.5 lg:col-span-4">{leftRooms.map(renderRoomCard)}</div>

        {/* CENTRO: Acciones según privilegios del rol activo */}
        <div className="flex flex-col gap-4 lg:col-span-4 lg:px-3 lg:pt-4">
          {stayBacklog.totalBlocks > 0 && (
            <div className="rounded-2xl border-2 border-brand-gold bg-brand-gold-soft/85 p-4 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-brand-gold-dark">
                    Estadías automáticas acumuladas
                  </p>
                  <p className="mt-0.5 font-heading text-sm font-bold text-brand-burgundy">
                    {stayBacklog.totalBlocks} estadía(s) · {stayBacklog.patientsCount} paciente(s)
                  </p>
                </div>
                <span className="tabular-clock rounded-xl bg-brand-burgundy px-2.5 py-1 text-xs font-bold text-white">
                  {formatMoney(stayBacklog.totalAmount)}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-slate-700">
                Se acumulan automáticamente cada 24h hasta registrar su pago (solo # Comprobante y Valor).
              </p>
              {(canCreateVoucher || canCreatePaymentOrder) && (
                <button
                  type="button"
                  onClick={onOpenPaymentOrders}
                  className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand-burgundy px-3 py-2 text-xs font-bold text-white hover:bg-brand-burgundy-dark"
                >
                  <Clock className="h-3.5 w-3.5 text-brand-gold" />
                  Ver estadías pendientes e imprimir A5
                </button>
              )}
            </div>
          )}

          {canCreateVoucher && (
            <div className="overflow-hidden rounded-3xl border border-brand-navy-border bg-brand-white shadow-sm">
              <div className="border-b-2 border-brand-gold bg-brand-navy px-6 py-4 text-center text-white">
                <p className="font-accent text-[11px] tracking-widest text-brand-gold-soft uppercase">
                  Atención Clínica 24/7
                </p>
                <h2 className="mt-0.5 font-heading text-lg font-bold tracking-tight lg:text-xl">
                  Ingreso de Comprobante
                </h2>
              </div>
              <div className="p-6 text-center">
                <p className="text-xs leading-relaxed text-slate-600 lg:text-sm">
                  Registra estancia (12h, 24h o manual), procedimientos, visitas médicas o facturas de imagenología multi-concepto.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenVoucherModal()}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-5 py-3.5 font-heading text-sm font-bold text-white shadow-xs transition hover:bg-brand-navy-dark lg:text-base"
                >
                  <FilePlus2 className="h-5 w-5 text-brand-cyan-border" />
                  Ingresar Comprobante
                </button>
              </div>
            </div>
          )}

          {(canCreatePaymentOrder || (canCreateVoucher && pendingOrdersCount > 0)) && (
            <button
              type="button"
              onClick={onOpenPaymentOrders}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border-2 border-brand-cyan-border bg-brand-cyan-soft px-5 py-4 text-left text-brand-navy shadow-xs transition hover:bg-brand-cyan hover:text-white"
            >
              <span className="flex items-center gap-2.5 font-heading text-sm font-bold uppercase">
                <ClipboardList className="h-5 w-5 shrink-0" />
                {canCreatePaymentOrder ? "Órdenes a Pagar (Enfermería)" : "Cobrar Órdenes Pendientes"}
              </span>
              {pendingOrdersCount > 0 && (
                <span className="rounded-full bg-brand-burgundy px-2.5 py-0.5 text-xs font-bold text-white">
                  {pendingOrdersCount}
                </span>
              )}
            </button>
          )}

          {canAdmitPatient && (
            <button
              type="button"
              onClick={() => onOpenAdmissionForBed(undefined)}
              className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-brand-burgundy px-6 py-4 font-heading text-sm font-bold tracking-wide text-white uppercase shadow-sm transition hover:bg-brand-burgundy-dark active:scale-[0.99] lg:text-base"
            >
              <UserPlus className="h-5 w-5 text-brand-gold" />
              Nuevo Paciente · Asignar Habitación
            </button>
          )}

          {canManageRooms && (
            <button
              type="button"
              onClick={onOpenFloorConfig}
              className="mx-auto inline-flex items-center gap-1.5 rounded-xl border border-brand-gold-border bg-brand-white px-4 py-2 text-xs font-semibold text-brand-navy transition hover:bg-brand-gold-soft lg:text-sm"
            >
              <Settings2 className="h-4 w-4 text-brand-gold-dark" />
              Configurar habitaciones
            </button>
          )}
        </div>

        {/* ALA DERECHA */}
        <div className="space-y-3.5 lg:col-span-4">{rightRooms.map(renderRoomCard)}</div>
      </div>
    </div>
  );
}
