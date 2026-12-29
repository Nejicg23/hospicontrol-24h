"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  Ban,
  Calendar,
  CheckCircle2,
  Download,
  HeartPulse,
  LayoutGrid,
  List,
  Phone,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import type {
  BookingStatus,
  DeviceBooking,
  DeviceType,
  Doctor,
  MonitoringDevice,
  NewDeviceBookingInput,
  Operator,
} from "@/types/hospital";
import { doDateRangesOverlap, formatMoney } from "@/lib/time";
import { exportDeviceBookingsXlsx } from "@/lib/excel-export";
import { OperatorSelect } from "@/components/OperatorSelect";

interface HolterMapaScreenProps {
  devices: MonitoringDevice[];
  bookings: DeviceBooking[];
  doctors: Doctor[];
  operators: Operator[];
  defaultUser: string;
  canManageHolter: boolean;
  onAddDevice: (input: {
    code: string;
    name: string;
    deviceType: DeviceType;
    defaultPrice: number;
  }) => void;
  onRemoveDevice: (id: string) => void;
  onAddBooking: (input: NewDeviceBookingInput) => boolean;
  onUpdateStatus: (id: string, status: BookingStatus) => void;
}

function toYmd(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(y, m - 1, d + days);
  return toYmd(dt);
}

function formatYmdFriendly(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  return new Intl.DateTimeFormat("es-EC", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(y, m - 1, d));
}

export function HolterMapaScreen({
  devices,
  bookings,
  doctors,
  operators,
  defaultUser,
  canManageHolter,
  onAddDevice,
  onRemoveDevice,
  onAddBooking,
  onUpdateStatus,
}: HolterMapaScreenProps) {
  const todayYmd = useMemo(() => toYmd(new Date()), []);
  const [viewMode, setViewMode] = useState<"lista" | "equipos">("lista");
  const [typeFilter, setTypeFilter] = useState<"all" | DeviceType>("all");
  const [dateScope, setDateScope] = useState<"all" | "today" | "next7" | "day">("all");
  const [selectedDate, setSelectedDate] = useState<string>(todayYmd);
  const [query, setQuery] = useState("");

  // Modal de nuevo agendamiento
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [formDeviceId, setFormDeviceId] = useState("");
  const [formPatient, setFormPatient] = useState("");
  const [formDocId, setFormDocId] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formDoctor, setFormDoctor] = useState("");
  const [formDate, setFormDate] = useState(todayYmd);
  const [formTime, setFormTime] = useState("08:00");
  const [formReturnDate, setFormReturnDate] = useState(addDaysYmd(todayYmd, 1));
  const [formReceipt, setFormReceipt] = useState("");
  const [formAmount, setFormAmount] = useState("60");
  const [formOperator, setFormOperator] = useState(defaultUser || "");
  const [formNotes, setFormNotes] = useState("");

  // Modal de configuración de equipos
  const [configOpen, setConfigOpen] = useState(false);
  const [newDevCode, setNewDevCode] = useState("");
  const [newDevName, setNewDevName] = useState("");
  const [newDevType, setNewDevType] = useState<DeviceType>("holter");
  const [newDevPrice, setNewDevPrice] = useState("60");

  const activeDevices = useMemo(() => devices.filter((d) => d.isActive), [devices]);

  const openNewBooking = (preselectedDeviceId?: string, preselectedDate?: string) => {
    const dev =
      (preselectedDeviceId && activeDevices.find((d) => d.id === preselectedDeviceId)) ||
      activeDevices[0];
    const start = preselectedDate || selectedDate || todayYmd;
    setFormDeviceId(dev?.id ?? "");
    setFormPatient("");
    setFormDocId("");
    setFormPhone("");
    setFormDoctor("");
    setFormDate(start);
    setFormTime("08:00");
    setFormReturnDate(addDaysYmd(start, 1));
    setFormReceipt("");
    setFormAmount(dev ? String(dev.defaultPrice) : "50");
    setFormOperator(defaultUser || "");
    setFormNotes("");
    setBookingModalOpen(true);
  };

  const filteredBookings = useMemo(() => {
    const q = query.trim().toLowerCase();
    const limit7 = addDaysYmd(todayYmd, 7);
    return bookings.filter((b) => {
      if (typeFilter !== "all" && b.deviceType !== typeFilter) return false;
      if (dateScope === "today" && b.scheduledDate !== todayYmd) return false;
      if (dateScope === "day" && b.scheduledDate !== selectedDate) return false;
      if (dateScope === "next7" && (b.scheduledDate < todayYmd || b.scheduledDate > limit7)) {
        return false;
      }
      if (q) {
        const hay = `${b.patientName} ${b.documentId} ${b.deviceCode} ${b.receiptNumber} ${b.recordedByName} ${b.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bookings, typeFilter, dateScope, selectedDate, todayYmd, query]);

  // Agrupación por fecha para la Vista Lista (clave para ver qué pacientes están agendados en cada fecha)
  const groupedByDate = useMemo(() => {
    const map = new Map<string, DeviceBooking[]>();
    for (const b of filteredBookings) {
      const list = map.get(b.scheduledDate) ?? [];
      list.push(b);
      map.set(b.scheduledDate, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredBookings]);

  const summary = useMemo(() => {
    const valid = filteredBookings.filter((b) => b.status !== "cancelado");
    const totalUsd = valid.reduce((s, b) => s + b.amount, 0);
    const holterUsd = valid.filter((b) => b.deviceType === "holter").reduce((s, b) => s + b.amount, 0);
    const mapaUsd = valid.filter((b) => b.deviceType === "mapa").reduce((s, b) => s + b.amount, 0);
    const agendados = valid.filter((b) => b.status === "agendado").length;
    const entregados = valid.filter((b) => b.status === "entregado").length;
    const devueltos = valid.filter((b) => b.status === "devuelto").length;
    return { count: valid.length, totalUsd, holterUsd, mapaUsd, agendados, entregados, devueltos };
  }, [filteredBookings]);

  const effectiveReturnDate = formReturnDate || addDaysYmd(formDate, 1);
  const invalidDateRange = Boolean(formDate && effectiveReturnDate && effectiveReturnDate < formDate);

  // Detectar conflicto por rango de fechas [scheduledDate, returnDate] en citas activas (agendado/entregado)
  const findDeviceConflict = (deviceId: string, start: string, end: string) =>
    bookings.find(
      (b) =>
        b.deviceId === deviceId &&
        (b.status === "agendado" || b.status === "entregado") &&
        doDateRangesOverlap(b.scheduledDate, b.returnDate, start, end)
    ) ?? null;

  const conflictingBooking = useMemo(() => {
    if (!formDeviceId || !formDate) return null;
    return findDeviceConflict(formDeviceId, formDate, effectiveReturnDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings, formDeviceId, formDate, effectiveReturnDate]);

  // Equipos alternativos libres en el mismo rango de fechas para cambiar en 1 clic
  const availableAlternativeDevices = useMemo(() => {
    if (!formDate || !conflictingBooking) return [];
    const selectedDev = activeDevices.find((d) => d.id === formDeviceId);
    return activeDevices.filter(
      (d) =>
        d.id !== formDeviceId &&
        (!selectedDev || d.deviceType === selectedDev.deviceType) &&
        !findDeviceConflict(d.id, formDate, effectiveReturnDate)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDevices, bookings, formDeviceId, formDate, effectiveReturnDate, conflictingBooking]);

  const handleBookingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !formDeviceId ||
      !formPatient.trim() ||
      !formReceipt.trim() ||
      !formOperator.trim() ||
      invalidDateRange ||
      conflictingBooking
    ) {
      return;
    }
    const ok = onAddBooking({
      deviceId: formDeviceId,
      patientName: formPatient,
      documentId: formDocId,
      phone: formPhone,
      requestingDoctor: formDoctor,
      scheduledDate: formDate,
      scheduledTime: formTime,
      returnDate: effectiveReturnDate,
      receiptNumber: formReceipt,
      amount: Number(formAmount) || 0,
      recordedByName: formOperator,
      notes: formNotes,
    });
    if (ok) {
      setBookingModalOpen(false);
    }
  };

  const handleAddDeviceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDevCode.trim()) return;
    onAddDevice({
      code: newDevCode,
      name: newDevName || newDevCode,
      deviceType: newDevType,
      defaultPrice: Number(newDevPrice) || 0,
    });
    setNewDevCode("");
    setNewDevName("");
  };

  const statusBadge = (status: BookingStatus) => {
    if (status === "entregado") {
      return "border-amber-300 bg-amber-100 text-amber-900";
    }
    if (status === "devuelto") {
      return "border-emerald-300 bg-emerald-100 text-emerald-900";
    }
    if (status === "cancelado") {
      return "border-rose-200 bg-rose-50 text-rose-600 line-through";
    }
    return "border-sky-300 bg-sky-100 text-sky-900";
  };

  return (
    <div className="space-y-4">
      {/* Cabecera + Resumen Contable + Acciones */}
      <div className="rounded-3xl border border-slate-200 bg-brand-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-brand-navy">
              Agendamiento Virtual · Préstamo de Dispositivos (24h)
            </span>
            <h2 className="mt-0.5 font-heading text-lg font-bold text-slate-900 sm:text-xl">
              Agenda de Holters y MAPAs (Presión Arterial)
            </h2>
            <p className="text-xs text-slate-500">
              Control de agenda por fecha, bloqueo automático de duplicados, entrega/devolución y revisión contable.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-2xl border border-brand-gold-border bg-brand-gold-soft px-4 py-2 text-right">
              <p className="text-[10px] font-semibold uppercase text-brand-gold-dark">
                Facturado ({summary.count}) · Holter {formatMoney(summary.holterUsd)} · MAPA {formatMoney(summary.mapaUsd)}
              </p>
              <p className="tabular-clock font-heading text-lg font-bold text-brand-burgundy">
                {formatMoney(summary.totalUsd)}
              </p>
            </div>
            {canManageHolter && (
              <button
                type="button"
                onClick={() => openNewBooking()}
                className="inline-flex items-center gap-2 rounded-xl bg-brand-burgundy px-4 py-3 font-heading text-xs font-bold uppercase text-white shadow-xs transition hover:bg-brand-burgundy-dark"
              >
                <Plus className="h-4 w-4 text-brand-gold" />
                Agendar Holter / MAPA
              </button>
            )}
            <button
              type="button"
              onClick={() => void exportDeviceBookingsXlsx(filteredBookings)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-3.5 py-3 text-xs font-bold text-white transition hover:bg-brand-navy-dark"
            >
              <Download className="h-4 w-4 text-brand-cyan-border" />
              Excel Contable
            </button>
            {canManageHolter && (
              <button
                type="button"
                onClick={() => setConfigOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-brand-gold-border bg-brand-white px-3 py-3 text-xs font-semibold text-brand-navy hover:bg-brand-gold-soft"
              >
                <Settings2 className="h-4 w-4 text-brand-gold-dark" />
                Equipos ({activeDevices.length})
              </button>
            )}
          </div>
        </div>

        {/* Barra de Vista Configurable (Lista por Fecha vs Tarjetas de Equipos) + Filtros */}
        <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-brand-navy-border bg-brand-navy-soft p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("lista")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  viewMode === "lista"
                    ? "bg-brand-navy text-white shadow-2xs"
                    : "text-brand-navy hover:bg-white/70"
                }`}
              >
                <List className="h-3.5 w-3.5" />
                Vista Lista por Fecha
              </button>
              <button
                type="button"
                onClick={() => setViewMode("equipos")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  viewMode === "equipos"
                    ? "bg-brand-navy text-white shadow-2xs"
                    : "text-brand-navy hover:bg-white/70"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Vista Equipos
              </button>
            </div>

            <div className="flex items-center gap-1.5 rounded-xl border border-brand-navy-border bg-brand-neutral px-2.5 py-1.5">
              <Calendar className="h-4 w-4 text-brand-navy" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setDateScope("day");
                }}
                className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none"
              />
            </div>

            {[
              { id: "all" as const, label: "Todas las fechas" },
              { id: "today" as const, label: "Hoy" },
              { id: "next7" as const, label: "Próx. 7 días" },
            ].map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setDateScope(sc.id)}
                className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                  dateScope === sc.id
                    ? "bg-brand-navy text-white"
                    : "bg-brand-neutral text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar paciente, equipo o #Comp..."
                className="w-full rounded-xl border border-slate-200 bg-brand-neutral py-1.5 pr-3 pl-8 text-xs font-medium text-slate-800 focus:border-brand-cyan focus:bg-brand-white focus:outline-none"
              />
            </div>

            {[
              { id: "all" as const, label: "Todos" },
              { id: "holter" as const, label: "Holter" },
              { id: "mapa" as const, label: "MAPA" },
            ].map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => setTypeFilter(tf.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  typeFilter === tf.id
                    ? "bg-brand-cyan text-white"
                    : "border border-slate-200 bg-brand-white text-brand-navy hover:bg-brand-cyan-soft"
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* CONTENIDO: VISTA LISTA POR FECHA */}
      {viewMode === "lista" ? (
        groupedByDate.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-sky-200 bg-white px-6 py-12 text-center">
            <p className="text-sm font-bold text-slate-600">
              No hay agendamientos de Holter o MAPA con este filtro.
            </p>
            <button
              type="button"
              onClick={() => openNewBooking()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-200 px-4 py-2 text-xs font-extrabold text-sky-950 hover:bg-sky-300/80"
            >
              <Plus className="h-4 w-4" />
              Agendar primer paciente
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByDate.map(([dateStr, items]) => {
              const dayTotal = items
                .filter((i) => i.status !== "cancelado")
                .reduce((s, i) => s + i.amount, 0);
              return (
                <div
                  key={dateStr}
                  className="overflow-hidden rounded-3xl border border-sky-100 bg-white shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-100 bg-gradient-to-r from-sky-50 via-indigo-50/50 to-emerald-50/40 px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-sky-700" />
                      <span className="text-sm font-black capitalize text-slate-800">
                        {formatYmdFriendly(dateStr)}
                      </span>
                      {dateStr === todayYmd && (
                        <span className="rounded-full bg-emerald-200 px-2 py-0.5 text-[10px] font-black text-emerald-950">
                          HOY
                        </span>
                      )}
                      <span className="text-xs font-semibold text-slate-500">
                        · {items.length} cita(s)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="tabular-clock rounded-xl bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-900">
                        Total día: {formatMoney(dayTotal)}
                      </span>
                      {canManageHolter && (
                        <button
                          type="button"
                          onClick={() => openNewBooking(undefined, dateStr)}
                          className="inline-flex items-center gap-1 rounded-xl border border-sky-300 bg-white px-2.5 py-1 text-xs font-extrabold text-sky-900 hover:bg-sky-50"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Agendar este día
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[820px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-extrabold uppercase text-slate-500">
                          <th className="px-4 py-2.5">Hora / Equipo</th>
                          <th className="px-4 py-2.5">Paciente</th>
                          <th className="px-4 py-2.5">Devolución (+1d)</th>
                          <th className="px-4 py-2.5">N° Comp.</th>
                          <th className="px-4 py-2.5 text-right">Valor</th>
                          <th className="px-4 py-2.5">Usuario</th>
                          <th className="px-4 py-2.5 text-center">Estado / Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {items.map((b) => (
                          <tr
                            key={b.id}
                            className={`transition hover:bg-sky-50/30 ${
                              b.status === "cancelado" ? "bg-rose-50/30 opacity-60" : ""
                            }`}
                          >
                            <td className="whitespace-nowrap px-4 py-3">
                              <span className="font-mono font-extrabold text-slate-800">
                                {b.scheduledTime}
                              </span>
                              <div className="mt-1 flex items-center gap-1">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                                    b.deviceType === "holter"
                                      ? "bg-violet-100 text-violet-900"
                                      : "bg-cyan-100 text-cyan-900"
                                  }`}
                                >
                                  {b.deviceType === "holter" ? (
                                    <Activity className="h-3 w-3" />
                                  ) : (
                                    <HeartPulse className="h-3 w-3" />
                                  )}
                                  {b.deviceCode}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-extrabold text-slate-800">{b.patientName}</p>
                              <p className="text-[11px] text-slate-500">
                                {b.documentId ? `CI: ${b.documentId}` : "Sin cédula"}
                                {b.phone ? ` · Tel: ${b.phone}` : ""}
                                {b.requestingDoctor ? ` · ${b.requestingDoctor}` : ""}
                              </p>
                              {b.notes && (
                                <p className="mt-0.5 text-[10px] italic text-slate-400">{b.notes}</p>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-600">
                              {b.returnDate}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-mono font-bold text-slate-800">
                              {b.receiptNumber}
                            </td>
                            <td className="tabular-clock whitespace-nowrap px-4 py-3 text-right text-sm font-black text-slate-800">
                              {formatMoney(b.amount)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-bold uppercase text-slate-700">
                              {b.recordedByName}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-center">
                              <div className="inline-flex flex-wrap items-center justify-center gap-1">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${statusBadge(b.status)}`}
                                >
                                  {b.status}
                                </span>
                                {canManageHolter && b.status === "agendado" && (
                                  <button
                                    type="button"
                                    onClick={() => onUpdateStatus(b.id, "entregado")}
                                    className="rounded-lg border border-amber-300 bg-amber-100 px-2 py-1 text-[10px] font-extrabold text-amber-900 hover:bg-amber-200"
                                  >
                                    Entregar
                                  </button>
                                )}
                                {canManageHolter && (b.status === "agendado" || b.status === "entregado") && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => onUpdateStatus(b.id, "devuelto")}
                                      className="inline-flex items-center gap-0.5 rounded-lg border border-emerald-300 bg-emerald-100 px-2 py-1 text-[10px] font-extrabold text-emerald-900 hover:bg-emerald-200"
                                    >
                                      <CheckCircle2 className="h-3 w-3" />
                                      Devuelto
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onUpdateStatus(b.id, "cancelado")}
                                      title="Anular agenda"
                                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                    >
                                      <Ban className="h-3.5 w-3.5" />
                                    </button>
                                  </>
                                )}
                                {canManageHolter && b.status === "devuelto" && (
                                  <button
                                    type="button"
                                    onClick={() => onUpdateStatus(b.id, "entregado")}
                                    title="Reabrir préstamo"
                                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* VISTA EQUIPOS / TARJETAS */
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {activeDevices
            .filter((d) => typeFilter === "all" || d.deviceType === typeFilter)
            .map((dev) => {
              const devBookings = bookings.filter(
                (b) => b.deviceId === dev.id && b.status !== "cancelado"
              );
              const activeLoan = devBookings.find((b) => b.status === "entregado");
              const upcoming = devBookings.filter(
                (b) => b.status === "agendado" && b.scheduledDate >= todayYmd
              );
              return (
                <div
                  key={dev.id}
                  className="flex flex-col justify-between rounded-3xl border border-sky-100 bg-white p-4 shadow-xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-black uppercase ${
                          dev.deviceType === "holter"
                            ? "bg-violet-100 text-violet-900"
                            : "bg-cyan-100 text-cyan-900"
                        }`}
                      >
                        {dev.deviceType === "holter" ? (
                          <Activity className="h-3.5 w-3.5" />
                        ) : (
                          <HeartPulse className="h-3.5 w-3.5" />
                        )}
                        {dev.code}
                      </span>
                      <span className="text-xs font-extrabold text-emerald-700">
                        {formatMoney(dev.defaultPrice)}/día
                      </span>
                    </div>
                    <h3 className="mt-2 text-sm font-black text-slate-800">{dev.name}</h3>

                    {activeLoan ? (
                      <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs">
                        <p className="text-[10px] font-black uppercase text-amber-800">
                          Prestado actualmente
                        </p>
                        <p className="mt-0.5 font-extrabold text-slate-900">
                          {activeLoan.patientName}
                        </p>
                        <p className="text-[11px] text-slate-600">
                          Devolver: <strong>{activeLoan.returnDate}</strong> · #{activeLoan.receiptNumber}
                        </p>
                        <div className="mt-2 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(activeLoan.id, "devuelto")}
                            className="rounded-lg border border-emerald-300 bg-emerald-100 px-2.5 py-1 text-[11px] font-extrabold text-emerald-900 hover:bg-emerald-200"
                          >
                            Marcar devuelto
                          </button>
                          {activeLoan.phone && (
                            <a
                              href={`tel:${activeLoan.phone}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200"
                            >
                              <Phone className="h-3 w-3" />
                              Llamar
                            </a>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs font-bold text-emerald-800">
                        Disponible en estación
                      </div>
                    )}

                    <div className="mt-3 space-y-1.5">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        Próximas citas ({upcoming.length})
                      </p>
                      {upcoming.length === 0 ? (
                        <p className="text-xs text-slate-400">Sin agenda pendiente.</p>
                      ) : (
                        upcoming.slice(0, 4).map((u) => (
                          <div
                            key={u.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-bold text-slate-800">{u.patientName}</p>
                              <p className="text-[10px] text-slate-500">
                                {u.scheduledDate} {u.scheduledTime} · #{u.receiptNumber}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onUpdateStatus(u.id, "entregado")}
                              className="shrink-0 rounded-lg bg-sky-100 px-2 py-1 text-[10px] font-extrabold text-sky-900 hover:bg-sky-200"
                            >
                              Entregar
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {canManageHolter && (
                    <button
                      type="button"
                      onClick={() => openNewBooking(dev.id)}
                      className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-sky-200 bg-sky-100 py-2 text-xs font-extrabold text-sky-950 hover:bg-sky-200"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Agendar {dev.code}
                    </button>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {/* MODAL: NUEVO AGENDAMIENTO HOLTER / MAPA */}
      {bookingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 p-0 backdrop-blur-xs sm:items-center sm:p-5">
          <div className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-brand-white shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b-2 border-brand-gold bg-brand-navy px-6 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <Activity className="h-5 w-5 text-brand-gold" />
                <div>
                  <h3 className="font-heading text-base font-bold">Agendar Préstamo de Holter / MAPA</h3>
                  <p className="text-xs text-white/80">
                    Préstamo de 1 día con registro de paciente y comprobante contable
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBookingModalOpen(false)}
                className="rounded-xl p-2 text-white/80 hover:bg-white/15"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleBookingSubmit} className="flex-1 space-y-4 overflow-y-auto p-6">
              <datalist id="holter-doctors-list">
                {doctors.map((d) => (
                  <option key={d.id} value={d.fullName} />
                ))}
              </datalist>

              {/* 1. Datos sencillos del paciente */}
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-sky-100 bg-sky-50/40 p-4 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    Nombre del paciente *
                  </label>
                  <input
                    type="text"
                    required
                    value={formPatient}
                    onChange={(e) => setFormPatient(e.target.value)}
                    placeholder="Nombre completo"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-bold text-slate-600">Cédula</label>
                  <input
                    type="text"
                    value={formDocId}
                    onChange={(e) => setFormDocId(e.target.value)}
                    placeholder="09..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-bold text-slate-600">Teléfono</label>
                  <input
                    type="tel"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="099..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-12">
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    Médico solicitante (opcional)
                  </label>
                  <input
                    type="text"
                    list="holter-doctors-list"
                    value={formDoctor}
                    onChange={(e) => setFormDoctor(e.target.value)}
                    placeholder="Ej. Dr. Javier Solís"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* 2. Dispositivo y fechas (préstamo 1 día) */}
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-violet-100 bg-violet-50/40 p-4 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    Dispositivo (Holter / MAPA) *
                  </label>
                  <select
                    required
                    value={formDeviceId}
                    onChange={(e) => {
                      setFormDeviceId(e.target.value);
                      const dev = activeDevices.find((d) => d.id === e.target.value);
                      if (dev) setFormAmount(String(dev.defaultPrice));
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
                  >
                    {activeDevices.map((d) => {
                      const busy = formDate ? findDeviceConflict(d.id, formDate, effectiveReturnDate) : null;
                      return (
                        <option key={d.id} value={d.id}>
                          {d.code} — {d.name} (${d.defaultPrice})
                          {busy ? ` · [OCUPADO ${busy.scheduledDate}→${busy.returnDate}]` : " · Disponible"}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    Fecha agendada *
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => {
                      setFormDate(e.target.value);
                      setFormReturnDate(addDaysYmd(e.target.value, 1));
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-bold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-slate-600">Hora</label>
                  <input
                    type="time"
                    value={formTime}
                    onChange={(e) => setFormTime(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-sm font-bold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-slate-600">Devolución</label>
                  <input
                    type="date"
                    required
                    min={formDate}
                    value={formReturnDate}
                    onChange={(e) => setFormReturnDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs font-bold"
                  />
                </div>

                {invalidDateRange && (
                  <div className="rounded-xl border-2 border-rose-300 bg-rose-100 px-3.5 py-2.5 text-xs font-extrabold text-rose-950 sm:col-span-12">
                    Agendamiento bloqueado: la fecha de devolución no puede ser anterior a la fecha agendada.
                  </div>
                )}

                {conflictingBooking && (
                  <div className="space-y-2 rounded-xl border-2 border-rose-300 bg-rose-100 px-3.5 py-3 text-xs text-rose-950 sm:col-span-12">
                    <p className="font-black uppercase">
                      Agendamiento bloqueado — Dispositivo ocupado en este rango de fechas
                    </p>
                    <p className="font-semibold">
                      <strong>{conflictingBooking.deviceCode}</strong> ya está{" "}
                      <strong>{conflictingBooking.status}</strong> del{" "}
                      <strong>{conflictingBooking.scheduledDate}</strong> al{" "}
                      <strong>{conflictingBooking.returnDate}</strong> con el paciente{" "}
                      <strong>{conflictingBooking.patientName}</strong> (Comp. #{conflictingBooking.receiptNumber}).
                    </p>
                    {availableAlternativeDevices.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[11px] font-bold text-rose-900">
                          Equipos disponibles en estas fechas:
                        </span>
                        {availableAlternativeDevices.map((alt) => (
                          <button
                            key={alt.id}
                            type="button"
                            onClick={() => {
                              setFormDeviceId(alt.id);
                              setFormAmount(String(alt.defaultPrice));
                            }}
                            className="rounded-lg border border-emerald-300 bg-emerald-100 px-2.5 py-1 text-[11px] font-extrabold text-emerald-950 hover:bg-emerald-200"
                          >
                            Cambiar a {alt.code}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] font-bold text-rose-800">
                        No hay otros equipos del mismo tipo libres en ese rango. Selecciona otras fechas o marca la devolución previa.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 3. Contabilidad (Comprobante + Valor + Usuario) */}
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 sm:grid-cols-12">
                <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-900 sm:col-span-12">
                  <Receipt className="h-4 w-4 text-emerald-700" />
                  Facturación y Revisión Contable
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    N° Comprobante / Factura *
                  </label>
                  <input
                    type="text"
                    required
                    value={formReceipt}
                    onChange={(e) => setFormReceipt(e.target.value)}
                    placeholder="Ej. 113201"
                    className="w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm font-mono font-bold"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    Valor ($ USD) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    className="w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm font-black"
                  />
                </div>
                <div className="sm:col-span-5">
                  <OperatorSelect
                    operators={operators}
                    value={formOperator}
                    onChange={setFormOperator}
                    label="Usuario que registra *"
                  />
                </div>
                <div className="sm:col-span-12">
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    Observaciones (opcional)
                  </label>
                  <input
                    type="text"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Ej. Entregar con pila nueva / cita 24h"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={Boolean(conflictingBooking) || invalidDateRange}
                className="w-full rounded-xl bg-brand-burgundy py-3.5 font-heading text-sm font-bold uppercase text-white shadow-xs transition hover:bg-brand-burgundy-dark disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
              >
                {conflictingBooking
                  ? "Bloqueado: Dispositivo ya agendado en ese rango de fechas"
                  : invalidDateRange
                    ? "Bloqueado: Rango de fechas inválido"
                    : "Guardar Agendamiento y Comprobante"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CONFIGURAR EQUIPOS HOLTER / MAPA */}
      {configOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs">
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-sky-100 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b-2 border-brand-gold bg-brand-navy px-6 py-4 text-white">
              <div>
                <h3 className="font-heading text-base font-bold text-white">
                  Configurar Equipos Holter y MAPA
                </h3>
                <p className="text-xs text-white/80">
                  Agrega o elimina dispositivos disponibles y define su valor sugerido por día.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                className="rounded-xl p-2 text-white/80 hover:bg-white/15"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              <form
                onSubmit={handleAddDeviceSubmit}
                className="grid grid-cols-1 gap-2.5 rounded-2xl border border-sky-200 bg-sky-50/60 p-4 sm:grid-cols-12"
              >
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                    Código *
                  </label>
                  <input
                    type="text"
                    required
                    value={newDevCode}
                    onChange={(e) => setNewDevCode(e.target.value.toUpperCase())}
                    placeholder="HOLTER-03"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-extrabold uppercase"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                    Nombre
                  </label>
                  <input
                    type="text"
                    value={newDevName}
                    onChange={(e) => setNewDevName(e.target.value)}
                    placeholder="Holter ECG #3"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                    Tipo
                  </label>
                  <select
                    value={newDevType}
                    onChange={(e) => {
                      const t = e.target.value as DeviceType;
                      setNewDevType(t);
                      setNewDevPrice(t === "holter" ? "60" : "45");
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs font-bold"
                  >
                    <option value="holter">Holter</option>
                    <option value="mapa">MAPA</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                    Valor ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newDevPrice}
                    onChange={(e) => setNewDevPrice(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
                  />
                </div>
                <div className="flex items-end sm:col-span-1">
                  <button
                    type="submit"
                    className="flex h-9 w-full items-center justify-center rounded-xl border border-sky-300 bg-sky-200 text-sky-950 hover:bg-sky-300/80"
                    title="Agregar equipo"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </form>

              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                {devices.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                    <div>
                      <p className="text-sm font-extrabold text-slate-800">
                        {d.code} · <span className="font-semibold text-slate-600">{d.name}</span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {d.deviceType === "holter" ? "Holter ECG" : "MAPA Presión"} · Tarifa: {formatMoney(d.defaultPrice)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveDevice(d.id)}
                      className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100"
                      title="Eliminar equipo"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
