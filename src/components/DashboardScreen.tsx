"use client";

import { useMemo, type CSSProperties } from "react";
import {
  Activity,
  AlertTriangle,
  BedDouble,
  CheckCircle2,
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

  const clinicalKpis = useMemo(() => {
    const activeBeds = beds.filter((b) => b.isActive);
    const totalBeds = activeBeds.length;
    let occupiedBeds = 0;
    let okCount = 0;
    let warningCount = 0;
    let overdueCount = 0;
    let totalBlocks = 0;
    let totalAmount = 0;
    let patientsCount = 0;

    for (const bed of activeBeds) {
      const adm = activeAdmissionsByBed.get(bed.id);
      if (!adm) continue;
      occupiedBeds += 1;
      const rem = getRemainingTime(adm.paidUntil, nowMs);
      if (rem.isOverdue) overdueCount += 1;
      else if (rem.urgency === "warning") warningCount += 1;
      else okCount += 1;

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

    const occupancyPct = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

    return {
      totalBeds,
      occupiedBeds,
      availableBeds: Math.max(0, totalBeds - occupiedBeds),
      occupancyPct,
      okCount,
      warningCount,
      overdueCount,
      totalBlocks,
      totalAmount: Number(totalAmount.toFixed(2)),
      patientsCount,
    };
  }, [beds, activeAdmissionsByBed, nowMs]);

  const stayBacklog = clinicalKpis;

  const renderRoomCard = (room: Room, idx: number) => {
    const roomBeds = bedsByRoom.get(room.id) ?? [];
    const occupiedInRoom = roomBeds.filter((b) => activeAdmissionsByBed.has(b.id)).length;

    return (
      <div
        key={room.id}
        style={{ "--stagger-i": idx } as CSSProperties}
        className="hc-card hc-card-hover hc-stagger-item overflow-hidden rounded-2xl"
      >
        <div className="hc-grad-navy-soft flex items-center justify-between border-b border-brand-navy-border/70 px-4 py-2.5">
          <span className="flex items-center gap-2 font-heading text-xs font-bold uppercase tracking-wider text-brand-navy">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-white text-brand-gold-dark shadow-2xs ring-1 ring-brand-gold-border/70">
              <BedDouble className="h-3.5 w-3.5" />
            </span>
            {room.name}
          </span>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
              occupiedInRoom === roomBeds.length && roomBeds.length > 0
                ? "border-brand-burgundy-border bg-brand-burgundy-soft text-brand-burgundy"
                : "border-brand-navy-border bg-white text-brand-navy"
            }`}
          >
            {occupiedInRoom}/{roomBeds.length}
          </span>
        </div>

        <div className="divide-y divide-slate-100/90">
          {roomBeds.map((bed) => {
            const adm = activeAdmissionsByBed.get(bed.id);

            if (!adm) {
              return (
                <button
                  key={bed.id}
                  type="button"
                  disabled={!canAdmitPatient}
                  onClick={() => canAdmitPatient && onOpenAdmissionForBed(bed.id)}
                  className="group flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors duration-200 hover:bg-brand-cyan-soft/55 disabled:cursor-default disabled:hover:bg-transparent"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-lg border border-dashed border-slate-300 bg-brand-neutral px-2 py-0.5 text-[11px] font-semibold text-slate-500 transition-colors duration-200 group-hover:border-brand-cyan group-hover:bg-brand-cyan-soft group-hover:text-brand-navy">
                      {bed.code}
                    </span>
                    <span className="text-xs font-medium text-slate-400 transition-colors duration-200 group-hover:text-brand-navy">
                      {canAdmitPatient ? "Disponible — asignar paciente" : "Disponible"}
                    </span>
                  </div>
                  {canAdmitPatient && (
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-400 transition-all duration-200 group-hover:bg-brand-cyan group-hover:text-white">
                      <Plus className="h-4 w-4" />
                    </span>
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
              ? "hc-grad-burgundy hc-alert-pulse border border-brand-burgundy text-white shadow-xs"
              : rem.urgency === "warning"
                ? "hc-grad-gold-soft border border-brand-gold text-brand-gold-dark ring-1 ring-brand-gold/30"
                : "hc-grad-emerald-soft border border-emerald-200 text-emerald-800";

            return (
              <div
                key={bed.id}
                className={`flex items-center justify-between gap-2 px-4 py-3 transition-colors duration-200 ${
                  rem.isOverdue
                    ? "bg-linear-to-r from-brand-burgundy-soft/75 to-white hover:from-brand-burgundy-soft"
                    : "hover:bg-brand-navy-soft/45"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectAdmission(adm.id)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <span
                    className={`shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-bold ring-1 ${
                      rem.isOverdue
                        ? "bg-brand-burgundy-soft text-brand-burgundy ring-brand-burgundy-border"
                        : "bg-brand-navy-soft text-brand-navy ring-brand-navy-border"
                    }`}
                  >
                    {bed.code}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800 transition-colors hover:text-brand-navy lg:text-[15px]">
                      {adm.patientName}
                    </p>
                    <p className="tabular-clock truncate text-[11px] font-medium text-slate-500">
                      Estancia: {elapsed.formatted}
                    </p>
                    {accrual.pendingCount > 0 && (
                      <p className="hc-grad-gold-soft mt-0.5 inline-flex items-center gap-1 rounded-md border border-brand-gold-border px-1.5 py-0.5 text-[10px] font-bold text-brand-burgundy">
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
                    className={`tabular-clock whitespace-nowrap rounded-full px-2.5 py-1.5 text-center text-xs font-bold transition duration-200 active:scale-95 lg:text-[13px] ${pillClasses}`}
                  >
                    {rem.formatted}
                  </button>
                  {accrual.pendingCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onPrintPendingStayA5(adm.id)}
                      aria-label="Imprimir orden de pago A5"
                      title="Imprimir orden de pago de estadías acumuladas (A5)"
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-brand-gold-border bg-brand-gold-soft text-brand-burgundy transition duration-200 hover:bg-brand-burgundy hover:text-white active:scale-95"
                    >
                      <Printer className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {canCreateVoucher && (
                    <button
                      type="button"
                      onClick={() => onOpenVoucherModal(adm.id)}
                      aria-label="Ingresar comprobante"
                      title="Ingresar comprobante"
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-brand-cyan-border bg-brand-cyan-soft text-brand-navy transition duration-200 hover:bg-brand-cyan hover:text-white active:scale-95"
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
    <div className="space-y-5">
      {/* Franja KPI Clínica en tiempo real (Healthcare App Shell) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div
          style={{ "--stagger-i": 0 } as CSSProperties}
          className="hc-card hc-stagger-item rounded-2xl p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-brand-navy">
              Ocupación Clínica
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-linear-to-br from-brand-navy-soft to-brand-cyan-soft text-brand-navy">
              <BedDouble className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="tabular-clock font-heading text-2xl font-bold text-slate-900">
              {clinicalKpis.occupiedBeds}/{clinicalKpis.totalBeds}
            </span>
            <span className="text-xs font-semibold text-brand-cyan-dark">
              {clinicalKpis.availableBeds} libre(s)
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-brand-navy-soft">
            <div
              className="hc-grad-navy h-full rounded-full transition-all duration-500"
              style={{ width: `${clinicalKpis.occupancyPct}%` }}
            />
          </div>
        </div>

        <div
          style={{ "--stagger-i": 1 } as CSSProperties}
          className="hc-card hc-stagger-item rounded-2xl p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
              Estancias al Día
            </span>
            <span className="hc-grad-emerald-soft flex h-8 w-8 items-center justify-center rounded-xl text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="tabular-clock font-heading text-2xl font-bold text-emerald-800">
              {clinicalKpis.okCount}
            </span>
            <span className="text-xs font-medium text-slate-500">
              {clinicalKpis.warningCount > 0
                ? `${clinicalKpis.warningCount} por vencer (<2h)`
                : "ciclo 24h vigente"}
            </span>
          </div>
        </div>

        <div
          style={{ "--stagger-i": 2 } as CSSProperties}
          className="hc-card hc-stagger-item rounded-2xl p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-brand-burgundy">
              Cortes Vencidos
            </span>
            <span className="hc-grad-burgundy-soft flex h-8 w-8 items-center justify-center rounded-xl text-brand-burgundy">
              <AlertTriangle className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="tabular-clock font-heading text-2xl font-bold text-brand-burgundy">
              {clinicalKpis.overdueCount}
            </span>
            <span className="text-xs font-medium text-slate-500">
              {clinicalKpis.totalBlocks > 0
                ? `${clinicalKpis.totalBlocks} est. acumulada(s)`
                : "sin atrasos"}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenPaymentOrders}
          style={{ "--stagger-i": 3 } as CSSProperties}
          className="hc-card hc-card-hover hc-stagger-item hc-grad-gold-soft rounded-2xl border-brand-gold-border p-4 text-left"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-brand-gold-dark">
              Pendiente de Cobro
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/90 text-brand-burgundy shadow-2xs">
              <Activity className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="tabular-clock font-heading text-xl font-bold text-brand-burgundy sm:text-2xl">
              {formatMoney(clinicalKpis.totalAmount)}
            </span>
            <span className="rounded-full bg-brand-burgundy px-2 py-0.5 text-[10px] font-bold text-white">
              {pendingOrdersCount} pend.
            </span>
          </div>
        </button>
      </div>

      {/* Plano de Hospitalización: Alas Izquierda / Centro Operativo / Ala Derecha */}
      <div className="rounded-3xl border border-brand-navy-border/60 bg-linear-to-b from-white/75 to-brand-navy-soft/35 p-4 shadow-xs backdrop-blur-xs sm:p-6 lg:p-7">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-7">
          {/* ALA IZQUIERDA */}
          <div className="space-y-3.5 lg:col-span-4">
            {leftRooms.map((room, idx) => renderRoomCard(room, idx))}
          </div>

          {/* CENTRO: Acciones según privilegios del rol activo */}
          <div className="flex flex-col gap-4 lg:col-span-4 lg:px-2 lg:pt-1">
            {stayBacklog.totalBlocks > 0 && (
              <div className="hc-grad-gold-soft rounded-2xl border-2 border-brand-gold p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-brand-gold-dark">
                      Estadías automáticas acumuladas
                    </p>
                    <p className="mt-0.5 font-heading text-sm font-bold text-brand-burgundy">
                      {stayBacklog.totalBlocks} estadía(s) · {stayBacklog.patientsCount} paciente(s)
                    </p>
                  </div>
                  <span className="hc-grad-burgundy tabular-clock rounded-xl px-2.5 py-1 text-xs font-bold text-white shadow-2xs">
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
                    className="hc-btn-burgundy mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-white"
                  >
                    <Clock className="h-3.5 w-3.5 text-brand-gold" />
                    Ver estadías pendientes e imprimir A5
                  </button>
                )}
              </div>
            )}

            {canCreateVoucher && (
              <div className="hc-card overflow-hidden rounded-3xl">
                <div className="hc-grad-navy border-b-2 border-brand-gold px-6 py-4 text-center text-white">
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
                    className="hc-btn-navy mt-5 flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 font-heading text-sm font-bold text-white lg:text-base"
                  >
                    <FilePlus2 className="h-5 w-5 text-brand-gold-soft" />
                    Ingresar Comprobante
                  </button>
                </div>
              </div>
            )}

            {(canCreatePaymentOrder || (canCreateVoucher && pendingOrdersCount > 0)) && (
              <button
                type="button"
                onClick={onOpenPaymentOrders}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border-2 border-brand-cyan-border bg-linear-to-r from-brand-cyan-soft to-brand-navy-soft px-5 py-4 text-left text-brand-navy shadow-xs transition duration-200 hover:border-brand-cyan hover:shadow-md active:scale-[0.99]"
              >
                <span className="flex items-center gap-2.5 font-heading text-sm font-bold uppercase">
                  <ClipboardList className="h-5 w-5 shrink-0 text-brand-cyan-dark" />
                  {canCreatePaymentOrder ? "Órdenes a Pagar (Enfermería)" : "Cobrar Órdenes Pendientes"}
                </span>
                {pendingOrdersCount > 0 && (
                  <span className="hc-grad-burgundy rounded-full px-2.5 py-0.5 text-xs font-bold text-white shadow-2xs">
                    {pendingOrdersCount}
                  </span>
                )}
              </button>
            )}

            {canAdmitPatient && (
              <button
                type="button"
                onClick={() => onOpenAdmissionForBed(undefined)}
                className="hc-btn-burgundy flex w-full items-center justify-center gap-2.5 rounded-2xl px-6 py-4 font-heading text-sm font-bold tracking-wide text-white uppercase lg:text-base"
              >
                <UserPlus className="h-5 w-5 text-brand-gold" />
                Nuevo Paciente · Asignar Habitación
              </button>
            )}

            {canManageRooms && (
              <button
                type="button"
                onClick={onOpenFloorConfig}
                className="mx-auto inline-flex items-center gap-1.5 rounded-xl border border-brand-gold-border bg-white px-4 py-2 text-xs font-semibold text-brand-navy shadow-2xs transition duration-200 hover:bg-brand-gold-soft lg:text-sm"
              >
                <Settings2 className="h-4 w-4 text-brand-gold-dark" />
                Configurar habitaciones
              </button>
            )}
          </div>

          {/* ALA DERECHA */}
          <div className="space-y-3.5 lg:col-span-4">
            {rightRooms.map((room, idx) => renderRoomCard(room, idx + leftRooms.length))}
          </div>
        </div>
      </div>
    </div>
  );
}
