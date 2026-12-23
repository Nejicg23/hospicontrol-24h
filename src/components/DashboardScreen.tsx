"use client";

import { useMemo } from "react";
import {
  BedDouble,
  FilePlus2,
  Plus,
  Receipt,
  Settings2,
  UserPlus,
} from "lucide-react";
import type { Admission, Bed, Room } from "@/types/hospital";
import { getElapsedStay, getRemainingTime } from "@/lib/time";

interface DashboardScreenProps {
  rooms: Room[];
  beds: Bed[];
  activeAdmissionsByBed: Map<string, Admission>;
  nowMs: number;
  onSelectAdmission: (admissionId: string) => void;
  onOpenVoucherModal: (preselectedAdmissionId?: string) => void;
  onOpenAdmissionForBed: (bedId?: string) => void;
  onOpenFloorConfig: () => void;
}

export function DashboardScreen({
  rooms,
  beds,
  activeAdmissionsByBed,
  nowMs,
  onSelectAdmission,
  onOpenVoucherModal,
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

  const renderRoomCard = (room: Room) => {
    const roomBeds = bedsByRoom.get(room.id) ?? [];

    return (
      <div
        key={room.id}
        className="overflow-hidden rounded-2xl border border-sky-100 bg-white/95 shadow-xs"
      >
        <div className="flex items-center justify-between border-b border-sky-100 bg-sky-50/70 px-3.5 py-2">
          <span className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-600">
            <BedDouble className="h-4 w-4 text-sky-400" />
            {room.name}
          </span>
          <span className="text-[11px] font-semibold text-slate-400">
            {roomBeds.filter((b) => activeAdmissionsByBed.has(b.id)).length}/{roomBeds.length}
          </span>
        </div>

        <div className="divide-y divide-sky-50">
          {roomBeds.map((bed) => {
            const adm = activeAdmissionsByBed.get(bed.id);

            if (!adm) {
              return (
                <button
                  key={bed.id}
                  type="button"
                  onClick={() => onOpenAdmissionForBed(bed.id)}
                  className="group flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition hover:bg-emerald-50/70"
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded-md border border-dashed border-sky-200 px-1.5 py-0.5 text-[11px] font-bold text-slate-400 group-hover:border-emerald-300 group-hover:text-emerald-700">
                      {bed.code}
                    </span>
                    <span className="text-xs font-medium text-slate-400 group-hover:text-emerald-700">
                      Disponible
                    </span>
                  </div>
                  <Plus className="h-4 w-4 text-slate-300 group-hover:text-emerald-500" />
                </button>
              );
            }

            const rem = getRemainingTime(adm.paidUntil, nowMs);
            const elapsed = getElapsedStay(adm.admittedAt, nowMs);
            const pillClasses = rem.isOverdue
              ? "border-2 border-rose-300 bg-rose-100/90 text-rose-800"
              : rem.urgency === "warning"
                ? "border-2 border-amber-300 bg-amber-100/90 text-amber-900 ring-2 ring-amber-200/70"
                : "border-2 border-emerald-300 bg-emerald-100/80 text-emerald-800";

            return (
              <div
                key={bed.id}
                className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 transition ${
                  rem.isOverdue ? "bg-rose-50/45 hover:bg-rose-50/75" : "hover:bg-sky-50/40"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectAdmission(adm.id)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <span className="shrink-0 rounded-md bg-indigo-100 px-2 py-0.5 text-[11px] font-extrabold text-indigo-800">
                    {bed.code}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-800 hover:text-sky-700 lg:text-[15px]">
                      {adm.patientName}
                    </p>
                    <p className="tabular-clock truncate text-[11px] font-semibold text-slate-500">
                      Estancia: {elapsed.formatted}
                    </p>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectAdmission(adm.id)}
                    title={`Saldo: ${rem.formatted} · Estancia: ${elapsed.formattedLong}`}
                    className={`tabular-clock whitespace-nowrap rounded-full px-3 py-1.5 text-center text-xs font-black transition active:scale-95 lg:text-[13px] ${pillClasses}`}
                  >
                    {rem.formatted}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenVoucherModal(adm.id)}
                    title="Ingresar comprobante"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-200 bg-sky-100/80 text-sky-800 transition hover:bg-sky-200"
                  >
                    <Receipt className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-3xl border border-sky-100 bg-gradient-to-br from-sky-50/60 via-white to-emerald-50/50 p-4 sm:p-6 lg:p-7">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start lg:gap-6">
        {/* ALA IZQUIERDA */}
        <div className="space-y-3 lg:col-span-4">
          {leftRooms.map(renderRoomCard)}
        </div>

        {/* CENTRO: Únicamente Ingreso de Comprobante y Nuevo Paciente / Asignar Habitación */}
        <div className="flex flex-col gap-4 lg:col-span-4 lg:px-3 lg:pt-6">
          <div className="rounded-3xl border-2 border-sky-200 bg-gradient-to-b from-sky-100/90 to-indigo-100/80 p-6 text-center text-slate-800 shadow-sm lg:p-7">
            <h2 className="text-lg font-black tracking-tight text-sky-950 lg:text-xl">Ingreso de Comprobante</h2>
            <p className="mt-1.5 text-xs text-sky-800/80 lg:text-sm">
              Estancia (12h/24h/manual), procedimientos/ítems, visita médica o imagenología
            </p>
            <button
              type="button"
              onClick={() => onOpenVoucherModal()}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl border border-sky-200 bg-white px-5 py-3.5 text-sm font-extrabold text-sky-900 shadow-xs transition hover:bg-sky-50 lg:text-base"
            >
              <FilePlus2 className="h-5 w-5 text-sky-600" />
              Ingresar Comprobante
            </button>
          </div>

          <button
            type="button"
            onClick={() => onOpenAdmissionForBed(undefined)}
            className="flex w-full items-center justify-center gap-2.5 rounded-3xl border-2 border-rose-300/80 bg-rose-200/85 px-6 py-4.5 text-sm font-black uppercase tracking-wide text-rose-950 shadow-xs transition hover:bg-rose-200 active:scale-[0.99] lg:text-base"
          >
            <UserPlus className="h-5 w-5 text-rose-800" />
            Nuevo Paciente · Asignar Habitación
          </button>

          <button
            type="button"
            onClick={onOpenFloorConfig}
            className="mx-auto inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-500 transition hover:bg-white hover:text-slate-700 lg:text-sm"
          >
            <Settings2 className="h-4 w-4" />
            Configurar habitaciones
          </button>
        </div>

        {/* ALA DERECHA */}
        <div className="space-y-3 lg:col-span-4">
          {rightRooms.map(renderRoomCard)}
        </div>
      </div>
    </div>
  );
}
