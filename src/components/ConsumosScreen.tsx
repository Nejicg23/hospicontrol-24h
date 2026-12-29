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
  Printer,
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
  canCreateVoucher: boolean;
  canVoidVoucher: boolean;
  onChangeActiveUser: (user: string) => void;
  onOpenVoucherModal: (admissionId?: string, kind?: VoucherKind) => void;
  onPrintVoucherA5: (voucher: Voucher) => void;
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
  canCreateVoucher,
  canVoidVoucher,
  onChangeActiveUser,
  onOpenVoucherModal,
  onPrintVoucherA5,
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
    <div className="space-y-5">
      {/* Cabecera: Usuario, Filtro por Día y Total */}
      <div className="rounded-3xl border border-slate-200 bg-brand-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-brand-navy">
              Módulo Clínico y Diagnóstico
            </span>
            <h2 className="mt-0.5 font-heading text-lg font-bold text-slate-900 sm:text-xl">
              Procedimientos, Ítems, Visitas e Imagenología
            </h2>
            <div className="mt-2 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-brand-neutral px-3 py-1.5">
              <UserCheck className="h-4 w-4 text-brand-navy" />
              <span className="text-xs font-semibold text-slate-500">Operador activo:</span>
              <select
                value={activeUser}
                onChange={(e) => onChangeActiveUser(e.target.value)}
                className="bg-transparent text-xs font-bold uppercase text-brand-burgundy focus:outline-none"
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

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-2xl border border-brand-gold-border bg-brand-gold-soft px-4 py-2 text-right">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-gold-dark">
                Total ({dateMode === "day" ? selectedDate : "Todos"}) · {totals.patients} pcte(s)
              </p>
              <p className="tabular-clock font-heading text-lg font-bold text-brand-burgundy">
                {formatMoney(totals.total)}
              </p>
            </div>
            {canCreateVoucher && (
              <button
                type="button"
                onClick={() =>
                  onOpenVoucherModal(undefined, kindFilter === "imaging" ? "imaging" : "consumption")
                }
                className="inline-flex items-center gap-2 rounded-xl bg-brand-burgundy px-4 py-3 font-heading text-xs font-bold text-white shadow-xs transition hover:bg-brand-burgundy-dark"
              >
                <FilePlus2 className="h-4 w-4 text-brand-gold" />
                {kindFilter === "imaging" ? "Nueva Fact. Imagenología" : "Nuevo Comprobante"}
              </button>
            )}
          </div>
        </div>

        {/* Barra de Filtro por Día + Buscador + Categoría */}
        <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-brand-navy-border bg-brand-navy-soft px-3 py-1.5">
              <Calendar className="h-4 w-4 text-brand-navy" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setDateMode("day");
                }}
                className="bg-transparent text-xs font-bold text-brand-navy focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedDate(todayStr);
                setDateMode("day");
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                dateMode === "day" && selectedDate === todayStr
                  ? "bg-brand-navy text-white"
                  : "bg-brand-neutral text-slate-600 hover:bg-slate-200/70"
              }`}
            >
              Hoy
            </button>

            <button
              type="button"
              onClick={() => setDateMode("all")}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                dateMode === "all"
                  ? "bg-brand-navy text-white"
                  : "bg-brand-neutral text-slate-600 hover:bg-slate-200/70"
              }`}
            >
              Todos los días
            </button>

            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar paciente o #Comp..."
                className="w-full rounded-xl border border-slate-200 bg-brand-neutral py-1.5 pr-3 pl-8 text-xs font-medium text-slate-800 focus:border-brand-cyan focus:bg-brand-white focus:outline-none"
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
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  kindFilter === k.id
                    ? "bg-brand-cyan text-white shadow-2xs"
                    : "border border-slate-200 bg-brand-white text-slate-700 hover:border-brand-cyan-border hover:bg-brand-cyan-soft hover:text-brand-navy"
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
        <div className="rounded-3xl border border-dashed border-slate-300 bg-brand-neutral/60 px-6 py-12 text-center">
          <p className="text-sm font-semibold text-slate-600">
            No hay comprobantes registrados {dateMode === "day" ? `para el día ${selectedDate}` : "con ese filtro"}.
          </p>
          {dateMode === "day" && (
            <button
              type="button"
              onClick={() => setDateMode("all")}
              className="mt-3 rounded-xl bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-navy-dark"
            >
              Ver todos los días
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByPatient.map((group) => {
            const isCollapsed = Boolean(collapsedGroups[group.admissionId]);
            return (
              <div
                key={group.admissionId}
                className="overflow-hidden rounded-3xl border border-slate-200 bg-brand-white shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-gold-border/50 bg-brand-neutral px-5 py-3.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.admissionId)}
                      className="rounded-lg p-1 text-slate-500 hover:bg-white"
                      aria-label="Contraer o expandir"
                    >
                      {isCollapsed ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronUp className="h-4 w-4" />
                      )}
                    </button>
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-navy text-white">
                      <User className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenPatientSheet(group.admissionId)}
                        className="truncate text-left font-heading text-sm font-bold text-slate-900 hover:text-brand-navy hover:underline"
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
                    <span className="tabular-clock rounded-xl border border-brand-gold-border bg-brand-gold-soft px-3 py-1.5 text-sm font-bold text-brand-burgundy">
                      {formatMoney(group.totalAmount)}
                    </span>
                    {canCreateVoucher && (
                      <button
                        type="button"
                        onClick={() => onOpenVoucherModal(group.admissionId)}
                        title="Agregar consumo o estadía a este paciente"
                        className="inline-flex items-center gap-1 rounded-xl bg-brand-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-navy-dark"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Agregar
                      </button>
                    )}
                  </div>
                </div>

                {!isCollapsed && (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left">
                      <thead>
                        <tr className="border-b border-slate-100 bg-brand-white text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          <th className="px-5 py-2.5">N° Comp.</th>
                          <th className="px-4 py-2.5">Descripción (Proced. / Ítem / Visita / Imagen)</th>
                          <th className="px-4 py-2.5 text-right">Valor</th>
                          <th className="px-4 py-2.5">Usuario</th>
                          <th className="px-4 py-2.5">Fecha</th>
                          <th className="w-20 px-2 py-2.5 text-center">Acc.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {group.items.map((v) => (
                          <tr
                            key={v.id}
                            className={`transition hover:bg-brand-neutral/60 ${
                              v.voided ? "bg-brand-burgundy-soft/40 text-slate-400 line-through" : ""
                            }`}
                          >
                            <td className="whitespace-nowrap px-5 py-3 align-top">
                              <span className="font-mono font-bold text-slate-900">
                                {v.receiptNumber}
                              </span>
                            </td>
                            <td className="px-4 py-3 align-top">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {v.kind === "stay" && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200">
                                    <Clock className="h-3 w-3" /> +{v.hoursAdded}h
                                  </span>
                                )}
                                {v.kind === "consumption" && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-navy-soft px-2.5 py-0.5 text-[10px] font-bold text-brand-navy ring-1 ring-brand-navy-border">
                                    <Pill className="h-3 w-3" /> Proced. / Ítem
                                  </span>
                                )}
                                {v.kind === "visit" && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-gold-soft px-2.5 py-0.5 text-[10px] font-bold text-brand-gold-dark ring-1 ring-brand-gold-border">
                                    <Stethoscope className="h-3 w-3" /> Visita{v.doctorName ? ` · ${v.doctorName}` : ""}
                                  </span>
                                )}
                                {v.kind === "imaging" && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-cyan-soft px-2.5 py-0.5 text-[10px] font-bold text-brand-navy ring-1 ring-brand-cyan-border">
                                    <Scan className="h-3 w-3 text-brand-cyan" /> Imagenología
                                  </span>
                                )}
                                {v.kind === "mixed" && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-burgundy-soft px-2.5 py-0.5 text-[10px] font-bold text-brand-burgundy ring-1 ring-brand-burgundy-border">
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
                                      className="inline-flex items-center gap-1 rounded-lg border border-brand-cyan-border bg-brand-cyan-soft/70 px-2 py-0.5 text-[10px] font-semibold text-brand-navy"
                                    >
                                      <span className="font-bold text-brand-cyan-dark">{item.modality}</span>
                                      <span>
                                        {item.quantity > 1 ? `${item.quantity}× ` : ""}
                                        {item.name}
                                      </span>
                                      <span className="font-bold text-brand-burgundy">
                                        {formatMoney(item.subtotal)}
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="tabular-clock whitespace-nowrap px-4 py-3 text-right align-top text-sm font-bold text-slate-900">
                              {formatMoney(v.amount)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 align-top font-semibold uppercase text-slate-700">
                              {v.recordedByName}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 align-top text-slate-500">
                              <span>{formatDateDDMMYY(v.createdAt)}</span>
                              <p className="text-[10px] text-slate-400">
                                {formatTimeOnly(v.createdAt)}
                              </p>
                            </td>
                            <td className="px-2 py-3 text-center align-top">
                              {!v.voided && (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => onPrintVoucherA5(v)}
                                    title="Imprimir comprobante en formato A5"
                                    className="rounded-lg p-1 text-brand-navy hover:bg-brand-navy-soft"
                                  >
                                    <Printer className="h-3.5 w-3.5" />
                                  </button>
                                  {canVoidVoucher && (
                                    <button
                                      type="button"
                                      onClick={() => onVoidVoucher(v.id)}
                                      title="Anular comprobante"
                                      className="rounded-lg p-1 text-slate-400 hover:bg-brand-burgundy-soft hover:text-brand-burgundy"
                                    >
                                      <Ban className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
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
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-l-4 border-brand-gold bg-brand-navy px-5 py-4 text-white shadow-xs">
            <span className="text-xs font-semibold text-white/90">
              Estadía: {formatMoney(totals.stay)} · Proced./Ítems: {formatMoney(totals.proc)} · Visitas:{" "}
              {formatMoney(totals.visits)} · Imagenología: {formatMoney(totals.imaging)} ({totals.count} comp.)
            </span>
            <span className="tabular-clock font-heading text-base font-bold text-brand-gold-soft">
              TOTAL: {formatMoney(totals.total)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
