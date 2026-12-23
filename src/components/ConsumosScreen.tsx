"use client";

import { useMemo, useState } from "react";
import {
  Ban,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  FilePlus2,
  Pill,
  Plus,
  Scan,
  Search,
  Sparkles,
  Stethoscope,
  User,
  UserCheck,
} from "lucide-react";
import type { Operator, Voucher, VoucherKind } from "@/types/hospital";
import { formatDateDDMMYY, formatMoney, formatTimeOnly } from "@/lib/time";

interface ConsumosScreenProps {
  vouchers: Voucher[];
  operators: Operator[];
  activeUser: string;
  onChangeActiveUser: (user: string) => void;
  onOpenVoucherModal: (admissionId?: string, kind?: VoucherKind) => void;
  onVoidVoucher: (voucherId: string) => void;
  onOpenPatientSheet: (admissionId: string) => void;
}

function toLocalDateStr(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function ConsumosScreen({
  vouchers,
  operators,
  activeUser,
  onChangeActiveUser,
  onOpenVoucherModal,
  onVoidVoucher,
  onOpenPatientSheet,
}: ConsumosScreenProps) {
  const todayStr = useMemo(() => toLocalDateStr(new Date()), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [dateMode, setDateMode] = useState<"day" | "all">("day");
  const [kindFilter, setKindFilter] = useState<VoucherKind | "all">("all");
  const [query, setQuery] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return vouchers.filter((v) => {
      if (dateMode === "day") {
        const voucherDay = toLocalDateStr(new Date(v.createdAt));
        if (voucherDay !== selectedDate) return false;
      }
      if (kindFilter !== "all" && v.kind !== kindFilter) return false;
      if (q) {
        const hay = `${v.receiptNumber} ${v.patientName} ${v.description} ${v.doctorName ?? ""} ${v.recordedByName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [vouchers, dateMode, selectedDate, kindFilter, query]);

  // Agrupar comprobantes por paciente
  const groupedByPatient = useMemo(() => {
    const map = new Map<
      string,
      {
        admissionId: string;
        patientName: string;
        items: Voucher[];
        validCount: number;
        totalAmount: number;
        stayAmount: number;
        procedureAmount: number;
        visitAmount: number;
        imagingAmount: number;
      }
    >();

    for (const v of filtered) {
      const existing = map.get(v.admissionId);
      if (!existing) {
        map.set(v.admissionId, {
          admissionId: v.admissionId,
          patientName: v.patientName,
          items: [v],
          validCount: v.voided ? 0 : 1,
          totalAmount: v.voided ? 0 : v.amount,
          stayAmount: !v.voided && (v.kind === "stay" || v.kind === "mixed") ? v.amount : 0,
          procedureAmount: !v.voided && v.kind === "consumption" ? v.amount : 0,
          visitAmount: !v.voided && v.kind === "visit" ? v.amount : 0,
          imagingAmount: !v.voided && v.kind === "imaging" ? v.amount : 0,
        });
      } else {
        existing.items.push(v);
        if (!v.voided) {
          existing.validCount += 1;
          existing.totalAmount += v.amount;
          if (v.kind === "stay" || v.kind === "mixed") existing.stayAmount += v.amount;
          if (v.kind === "consumption") existing.procedureAmount += v.amount;
          if (v.kind === "visit") existing.visitAmount += v.amount;
          if (v.kind === "imaging") existing.imagingAmount += v.amount;
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => b.totalAmount - a.totalAmount);
  }, [filtered]);

  const totals = useMemo(() => {
    const valid = filtered.filter((v) => !v.voided);
    const total = valid.reduce((s, v) => s + v.amount, 0);
    const stay = valid
      .filter((v) => v.kind === "stay" || v.kind === "mixed")
      .reduce((s, v) => s + v.amount, 0);
    const proc = valid
      .filter((v) => v.kind === "consumption")
      .reduce((s, v) => s + v.amount, 0);
    const visits = valid
      .filter((v) => v.kind === "visit")
      .reduce((s, v) => s + v.amount, 0);
    const imaging = valid
      .filter((v) => v.kind === "imaging")
      .reduce((s, v) => s + v.amount, 0);
    return { count: valid.length, patients: groupedByPatient.length, total, stay, proc, visits, imaging };
  }, [filtered, groupedByPatient.length]);

  const toggleGroup = (admissionId: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [admissionId]: !prev[admissionId] }));
  };

  return (
    <div className="space-y-4">
      {/* Cabecera: Usuario, Filtro por Día y Total */}
      <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2">
              <UserCheck className="h-4 w-4 text-sky-600" />
              <span className="text-xs font-bold text-slate-500">Usuario:</span>
              <select
                value={activeUser}
                onChange={(e) => onChangeActiveUser(e.target.value)}
                className="bg-transparent text-xs font-extrabold uppercase text-slate-900 focus:outline-none"
                aria-label="Usuario activo"
              >
                <option value="">Seleccionar...</option>
                {operators
                  .filter((o) => o.isActive)
                  .map((op) => (
                    <option key={op.id} value={op.username}>
                      {op.username}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                Total ({dateMode === "day" ? selectedDate : "Todos"}) · {totals.patients} pcte(s)
              </p>
              <p className="tabular-clock text-lg font-black text-emerald-800">
                {formatMoney(totals.total)}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenVoucherModal(undefined, kindFilter === "imaging" ? "imaging" : "consumption")
              }
              className="inline-flex items-center gap-2 rounded-2xl border border-sky-300 bg-sky-200/90 px-4 py-3 text-xs font-extrabold text-sky-950 shadow-2xs transition hover:bg-sky-200"
            >
              <FilePlus2 className="h-4 w-4 text-sky-800" />
              {kindFilter === "imaging" ? "Nueva Fact. Imagenología" : "Nuevo Comprobante"}
            </button>
          </div>
        </div>

        {/* Barra de Filtro por Día + Buscador + Categoría */}
        <div className="mt-4 flex flex-col gap-2.5 border-t border-slate-100 pt-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {/* Selector por día */}
            <div className="flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-2.5 py-1.5">
              <Calendar className="h-4 w-4 text-blue-600" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setDateMode("day");
                }}
                className="bg-transparent text-xs font-extrabold text-slate-900 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedDate(todayStr);
                setDateMode("day");
              }}
              className={`rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
                dateMode === "day" && selectedDate === todayStr
                  ? "bg-indigo-200 text-indigo-950"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
              }`}
            >
              Hoy
            </button>

            <button
              type="button"
              onClick={() => setDateMode("all")}
              className={`rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
                dateMode === "all"
                  ? "bg-indigo-200 text-indigo-950"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
              }`}
            >
              Todos los días
            </button>

            <div className="relative min-w-[190px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar paciente o #Comp..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs font-medium text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "all" as const, label: "Todo" },
              { id: "stay" as const, label: "Estadía" },
              { id: "consumption" as const, label: "Procedimientos / Ítems" },
              { id: "visit" as const, label: "Visitas Médicas" },
              { id: "imaging" as const, label: "Imagenología" },
              { id: "mixed" as const, label: "Mixto" },
            ].map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => setKindFilter(k.id)}
                className={`rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
                  kindFilter === k.id
                    ? "bg-sky-200 text-sky-950 ring-1 ring-sky-300"
                    : "bg-sky-50 text-sky-800 hover:bg-sky-100"
                }`}
              >
                {k.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Listado AGRUPADO POR PACIENTE */}
      {groupedByPatient.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <p className="text-sm font-bold text-slate-600">
            No hay procedimientos ni ítems registrados {dateMode === "day" ? `para el día ${selectedDate}` : "con ese filtro"}.
          </p>
          {dateMode === "day" && (
            <button
              type="button"
              onClick={() => setDateMode("all")}
              className="mt-3 rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-slate-800"
            >
              Ver todos los días
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {groupedByPatient.map((group) => {
            const isCollapsed = Boolean(collapsedGroups[group.admissionId]);
            return (
              <div
                key={group.admissionId}
                className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"
              >
                {/* Cabecera del grupo de paciente */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/90 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.admissionId)}
                      className="rounded-lg p-1 text-slate-500 hover:bg-slate-200"
                      aria-label="Contraer o expandir"
                    >
                      {isCollapsed ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronUp className="h-4 w-4" />
                      )}
                    </button>
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                      <User className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenPatientSheet(group.admissionId)}
                        className="truncate text-left text-sm font-extrabold text-slate-900 hover:text-blue-700 hover:underline"
                      >
                        {group.patientName}
                      </button>
                      <p className="text-[11px] font-medium text-slate-500">
                        {group.validCount} comp. · Estadía: {formatMoney(group.stayAmount)} · Proced./Ítems:{" "}
                        {formatMoney(group.procedureAmount)} · Visitas: {formatMoney(group.visitAmount)}
                        {group.imagingAmount > 0 ? ` · Imagenología: ${formatMoney(group.imagingAmount)}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="tabular-clock rounded-xl bg-emerald-50 px-3 py-1.5 text-sm font-black text-emerald-800 ring-1 ring-emerald-200">
                      {formatMoney(group.totalAmount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenVoucherModal(group.admissionId)}
                      title="Agregar consumo o estadía a este paciente"
                      className="inline-flex items-center gap-1 rounded-xl border border-sky-300 bg-sky-100 px-2.5 py-1.5 text-xs font-extrabold text-sky-900 hover:bg-sky-200"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Agregar
                    </button>
                  </div>
                </div>

                {/* Tabla de comprobantes del paciente */}
                {!isCollapsed && (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left">
                      <thead>
                        <tr className="border-b border-slate-100 bg-white text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                          <th className="px-4 py-2">N° Comp.</th>
                          <th className="px-4 py-2">Descripción (Proced. / Ítem / Visita)</th>
                          <th className="px-4 py-2 text-right">Valor</th>
                          <th className="px-4 py-2">Usuario</th>
                          <th className="px-4 py-2">Fecha</th>
                          <th className="w-12 px-2 py-2 text-center">An.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {group.items.map((v) => (
                          <tr
                            key={v.id}
                            className={`transition hover:bg-slate-50 ${
                              v.voided ? "bg-rose-50/40 text-slate-400 line-through" : ""
                            }`}
                          >
                            <td className="whitespace-nowrap px-4 py-2.5 align-top">
                              <span className="font-mono font-extrabold text-slate-900">
                                {v.receiptNumber}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 align-top">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {v.kind === "stay" && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                                    <Clock className="h-3 w-3" /> +{v.hoursAdded}h
                                  </span>
                                )}
                                {v.kind === "consumption" && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-extrabold text-blue-800">
                                    <Pill className="h-3 w-3" /> Proced. / Ítem
                                  </span>
                                )}
                                {v.kind === "visit" && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-extrabold text-indigo-800">
                                    <Stethoscope className="h-3 w-3" /> Visita{v.doctorName ? ` · ${v.doctorName}` : ""}
                                  </span>
                                )}
                                {v.kind === "imaging" && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-cyan-100 px-2 py-0.5 text-[10px] font-extrabold text-cyan-900">
                                    <Scan className="h-3 w-3" /> Imagenología
                                  </span>
                                )}
                                {v.kind === "mixed" && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-extrabold text-violet-800">
                                    <Sparkles className="h-3 w-3" /> +{v.hoursAdded}h + Ítem
                                  </span>
                                )}
                                <span className="font-medium text-slate-700">{v.description}</span>
                              </div>
                              {v.kind === "imaging" && v.items && v.items.length > 0 && (
                                <div className="mt-1.5 flex flex-wrap gap-1">
                                  {v.items.map((item) => (
                                    <span
                                      key={item.id}
                                      className="inline-flex items-center gap-1 rounded-lg border border-cyan-200 bg-cyan-50/80 px-2 py-0.5 text-[10px] font-semibold text-cyan-950"
                                    >
                                      <span className="font-black text-cyan-700">{item.modality}</span>
                                      <span>
                                        {item.quantity > 1 ? `${item.quantity}× ` : ""}
                                        {item.name}
                                      </span>
                                      <span className="font-extrabold text-emerald-800">
                                        {formatMoney(item.subtotal)}
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="tabular-clock whitespace-nowrap px-4 py-2.5 text-right align-top text-sm font-extrabold text-slate-900">
                              {formatMoney(v.amount)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 align-top font-bold uppercase text-slate-700">
                              {v.recordedByName}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 align-top text-slate-500">
                              <span>{formatDateDDMMYY(v.createdAt)}</span>
                              <p className="text-[10px] text-slate-400">
                                {formatTimeOnly(v.createdAt)}
                              </p>
                            </td>
                            <td className="px-2 py-2.5 text-center align-top">
                              {!v.voided && (
                                <button
                                  type="button"
                                  onClick={() => onVoidVoucher(v.id)}
                                  title="Anular comprobante"
                                  className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}

          {/* Resumen general al pie */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-100/80 px-5 py-3.5 text-emerald-950">
            <span className="text-xs font-bold text-emerald-800">
              Estadía: {formatMoney(totals.stay)} · Proced./Ítems: {formatMoney(totals.proc)} · Visitas:{" "}
              {formatMoney(totals.visits)} · Imagenología: {formatMoney(totals.imaging)} ({totals.count} comp.)
            </span>
            <span className="tabular-clock text-base font-black text-emerald-900">
              TOTAL: {formatMoney(totals.total)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
