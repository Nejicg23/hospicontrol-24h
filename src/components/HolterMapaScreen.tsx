"use client";

import { useMemo, useState, type CSSProperties } from "react";
import {
  Activity,
  Ban,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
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
  Table2,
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

type HolterViewMode = "cronograma" | "calendario" | "equipos" | "lista";
type DayStatusFilter = "all" | "available" | "occupied";

function toYmd(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function fromYmd(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d);
}

function addDaysYmd(ymd: string, days: number): string {
  const dt = fromYmd(ymd);
  dt.setDate(dt.getDate() + days);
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

function formatYmdShort(ymd: string, includeYear = false): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  return new Intl.DateTimeFormat("es-EC", {
    day: "numeric",
    month: "short",
    ...(includeYear ? { year: "numeric" } : {}),
  }).format(new Date(y, m - 1, d));
}

function shortPatientLabel(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || "Paciente";
  return `${parts[0]} ${parts[1][0]}.`;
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
  const [viewMode, setViewMode] = useState<HolterViewMode>("cronograma");
  const [typeFilter, setTypeFilter] = useState<"all" | DeviceType>("all");
  const [dayStatusFilter, setDayStatusFilter] = useState<DayStatusFilter>("all");
  const [dateScope, setDateScope] = useState<"all" | "today" | "next7" | "day">("all");
  const [selectedDate, setSelectedDate] = useState<string>(todayYmd);
  const [query, setQuery] = useState("");

  // Controles de Cronograma (Matriz / Gantt) y Calendario Mensual
  const [timelineStart, setTimelineStart] = useState<string>(() => addDaysYmd(todayYmd, -1));
  const [timelineDaysCount, setTimelineDaysCount] = useState<number>(14);
  const [calendarYear, setCalendarYear] = useState<number>(() => new Date().getFullYear());
  const [calendarMonth, setCalendarMonth] = useState<number>(() => new Date().getMonth());

  // Modal detalle rápido de reserva (desde Cronograma / Calendario / Tarjetas)
  const [detailBookingId, setDetailBookingId] = useState<string | null>(null);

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

  // Helper consistente con la regla semiabierta [scheduledDate, returnDate) de BD y doDateRangesOverlap
  const getActiveBookingOnDate = (deviceId: string, ymd: string): DeviceBooking | null => {
    const nextDay = addDaysYmd(ymd, 1);
    return (
      bookings.find(
        (b) =>
          b.deviceId === deviceId &&
          (b.status === "agendado" || b.status === "entregado") &&
          doDateRangesOverlap(b.scheduledDate, b.returnDate, ymd, nextDay)
      ) ?? null
    );
  };

  const getReturnedBookingOnDate = (deviceId: string, ymd: string): DeviceBooking | null => {
    const nextDay = addDaysYmd(ymd, 1);
    return (
      bookings.find(
        (b) =>
          b.deviceId === deviceId &&
          b.status === "devuelto" &&
          doDateRangesOverlap(b.scheduledDate, b.returnDate, ymd, nextDay)
      ) ?? null
    );
  };

  const syncQueryDate = (nextYmd: string, switchScopeToDay = false) => {
    if (!nextYmd) return;
    setSelectedDate(nextYmd);
    const dt = fromYmd(nextYmd);
    setCalendarYear(dt.getFullYear());
    setCalendarMonth(dt.getMonth());
    setTimelineStart(addDaysYmd(nextYmd, -1));
    if (switchScopeToDay) setDateScope("day");
  };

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

  // Dispositivos filtrados por tipo, texto y estado en `selectedDate`
  const filteredDevices = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeDevices.filter((dev) => {
      if (typeFilter !== "all" && dev.deviceType !== typeFilter) return false;
      const bookingOnDate = getActiveBookingOnDate(dev.id, selectedDate);
      if (dayStatusFilter === "available" && bookingOnDate) return false;
      if (dayStatusFilter === "occupied" && !bookingOnDate) return false;
      if (q) {
        const hay = `${dev.code} ${dev.name} ${dev.deviceType} ${bookingOnDate?.patientName ?? ""} ${bookingOnDate?.receiptNumber ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDevices, bookings, typeFilter, dayStatusFilter, selectedDate, query]);

  // KPIs dinámicos para la fecha de consulta (`selectedDate`)
  const availabilityKpis = useMemo(() => {
    let available = 0;
    let occupied = 0;
    let deliveredNow = 0;
    for (const dev of activeDevices) {
      const b = getActiveBookingOnDate(dev.id, selectedDate);
      if (b) {
        occupied += 1;
        if (b.status === "entregado") deliveredNow += 1;
      } else {
        available += 1;
      }
    }
    const allDelivered = bookings.filter((b) => b.status === "entregado").length;
    const allUpcoming = bookings.filter(
      (b) => b.status === "agendado" && b.scheduledDate >= todayYmd
    ).length;
    return {
      total: activeDevices.length,
      available,
      occupied,
      deliveredNow,
      allDelivered,
      allUpcoming,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDevices, bookings, selectedDate, todayYmd]);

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

  // Agrupación por fecha para la Vista Lista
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
    const holterUsd = valid
      .filter((b) => b.deviceType === "holter")
      .reduce((s, b) => s + b.amount, 0);
    const mapaUsd = valid
      .filter((b) => b.deviceType === "mapa")
      .reduce((s, b) => s + b.amount, 0);
    return { count: valid.length, totalUsd, holterUsd, mapaUsd };
  }, [filteredBookings]);

  // Días visibles del Cronograma (7 / 14 / 21 días)
  const timelineDays = useMemo(() => {
    return Array.from({ length: timelineDaysCount }, (_, idx) => addDaysYmd(timelineStart, idx));
  }, [timelineStart, timelineDaysCount]);

  // Celdas del Calendario Mensual (lunes a domingo)
  const calendarData = useMemo(() => {
    const first = new Date(calendarYear, calendarMonth, 1);
    const last = new Date(calendarYear, calendarMonth + 1, 0);
    const startOffset = (first.getDay() + 6) % 7; // Lun=0 ... Dom=6
    const daysInMonth = last.getDate();
    const label = new Intl.DateTimeFormat("es-EC", {
      month: "long",
      year: "numeric",
    }).format(first);
    const days = Array.from({ length: daysInMonth }, (_, idx) =>
      toYmd(new Date(calendarYear, calendarMonth, idx + 1))
    );
    return { label, startOffset, days };
  }, [calendarYear, calendarMonth]);

  const effectiveReturnDate = formReturnDate || addDaysYmd(formDate, 1);
  const invalidDateRange = Boolean(formDate && effectiveReturnDate && effectiveReturnDate < formDate);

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
      return "border-brand-burgundy-border bg-brand-burgundy-soft text-brand-burgundy";
    }
    if (status === "devuelto") {
      return "border-emerald-300 bg-emerald-50 text-emerald-800";
    }
    if (status === "cancelado") {
      return "border-slate-200 bg-slate-100 text-slate-500 line-through";
    }
    return "border-brand-cyan-border bg-brand-cyan-soft text-brand-navy";
  };

  const detailBooking = detailBookingId
    ? bookings.find((b) => b.id === detailBookingId) ?? null
    : null;

  return (
    <div className="space-y-5">
      {/* Cabecera + Resumen Contable + Fecha de Consulta + Acciones */}
      <div className="hc-card rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-brand-navy">
              Agendamiento Virtual · Préstamo de Dispositivos (24h)
            </span>
            <h2 className="mt-0.5 font-heading text-lg font-bold text-slate-900 sm:text-xl">
              Agenda y Disponibilidad de Holters y MAPAs
            </h2>
            <p className="text-xs text-slate-500">
              Cronograma visual por dispositivo, calendario mensual, bloqueo automático de solapamientos y revisión contable.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="hc-grad-gold-soft rounded-2xl border border-brand-gold-border px-4 py-2 text-right shadow-2xs">
              <p className="text-[10px] font-semibold uppercase text-brand-gold-dark">
                Facturado ({summary.count}) · Holter {formatMoney(summary.holterUsd)} · MAPA{" "}
                {formatMoney(summary.mapaUsd)}
              </p>
              <p className="tabular-clock font-heading text-lg font-bold text-brand-burgundy">
                {formatMoney(summary.totalUsd)}
              </p>
            </div>
            {canManageHolter && (
              <button
                type="button"
                onClick={() => openNewBooking()}
                className="hc-btn-burgundy inline-flex items-center gap-2 rounded-xl px-4 py-3 font-heading text-xs font-bold uppercase text-white"
              >
                <Plus className="h-4 w-4 text-brand-gold" />
                Agendar Holter / MAPA
              </button>
            )}
            <button
              type="button"
              onClick={() => void exportDeviceBookingsXlsx(filteredBookings)}
              className="hc-btn-navy inline-flex items-center gap-1.5 rounded-xl px-3.5 py-3 text-xs font-bold text-white"
            >
              <Download className="h-4 w-4 text-brand-cyan-border" />
              Excel Contable
            </button>
            {canManageHolter && (
              <button
                type="button"
                onClick={() => setConfigOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-brand-gold-border bg-brand-white px-3 py-3 text-xs font-semibold text-brand-navy transition hover:bg-brand-gold-soft"
              >
                <Settings2 className="h-4 w-4 text-brand-gold-dark" />
                Equipos ({activeDevices.length})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Franja KPI Dinámica para la Fecha de Consulta */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div
          style={{ "--stagger-i": 0 } as CSSProperties}
          className="hc-card hc-stagger-item flex items-center justify-between rounded-2xl p-4"
        >
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-navy">
              Total Dispositivos
            </p>
            <p className="tabular-clock mt-1 font-heading text-2xl font-bold text-slate-900">
              {availabilityKpis.total}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Inventario Holter + MAPA</p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-brand-navy-soft to-brand-cyan-soft text-brand-navy">
            <Activity className="h-5 w-5" />
          </span>
        </div>

        <div
          style={{ "--stagger-i": 1 } as CSSProperties}
          className="hc-card hc-stagger-item flex items-center justify-between rounded-2xl border-emerald-200/80 p-4"
        >
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Disponibles
            </p>
            <p className="tabular-clock mt-1 font-heading text-2xl font-bold text-emerald-700">
              {availabilityKpis.available}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Libres el {formatYmdShort(selectedDate)}
            </p>
          </div>
          <span className="hc-grad-emerald-soft flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-emerald-700">
            <CheckCircle2 className="h-5 w-5" />
          </span>
        </div>

        <div
          style={{ "--stagger-i": 2 } as CSSProperties}
          className="hc-card hc-stagger-item flex items-center justify-between rounded-2xl border-brand-burgundy-border/80 p-4"
        >
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-burgundy">
              Ocupados
            </p>
            <p className="tabular-clock mt-1 font-heading text-2xl font-bold text-brand-burgundy">
              {availabilityKpis.occupied}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Con reserva el {formatYmdShort(selectedDate)}
            </p>
          </div>
          <span className="hc-grad-burgundy-soft flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-brand-burgundy">
            <Clock className="h-5 w-5" />
          </span>
        </div>

        <div
          style={{ "--stagger-i": 3 } as CSSProperties}
          className="hc-card hc-stagger-item hc-grad-gold-soft flex items-center justify-between rounded-2xl border-brand-gold-border p-4"
        >
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-gold-dark">
              En Uso / Agenda
            </p>
            <p className="tabular-clock mt-1 font-heading text-2xl font-bold text-brand-burgundy">
              {availabilityKpis.allDelivered}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600">
              {availabilityKpis.allUpcoming} próx. agendada(s)
            </p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/90 text-brand-navy shadow-2xs">
            <HeartPulse className="h-5 w-5 text-brand-burgundy" />
          </span>
        </div>
      </div>

      {/* Barra de Selector de Vistas (4 modos) + Fecha de Consulta + Filtros */}
      <div className="hc-card rounded-2xl p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          {/* 4 Pestañas de Vistas */}
          <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-brand-navy-border bg-brand-navy-soft p-1">
            {[
              { id: "cronograma" as const, label: "Cronograma", icon: Table2 },
              { id: "calendario" as const, label: "Calendario Mensual", icon: CalendarDays },
              { id: "equipos" as const, label: "Tarjetas (Día)", icon: LayoutGrid },
              { id: "lista" as const, label: "Lista Contable", icon: List },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = viewMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? "bg-brand-navy text-white shadow-xs"
                      : "text-brand-navy hover:bg-white/75"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Fecha de consulta + Buscador + Filtros */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-brand-navy-border bg-brand-neutral px-2.5 py-1.5">
              <Calendar className="h-4 w-4 text-brand-navy" />
              <span className="hidden text-[11px] font-semibold text-slate-500 sm:inline">
                Fecha:
              </span>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => syncQueryDate(e.target.value, viewMode === "lista")}
                className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => syncQueryDate(todayYmd, false)}
                className="rounded-lg border border-brand-navy-border bg-white px-2 py-0.5 text-[10px] font-bold text-brand-navy hover:bg-brand-navy-soft"
              >
                Hoy
              </button>
            </div>

            <div className="relative min-w-[180px] flex-1 sm:max-w-[220px]">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar equipo, paciente..."
                className="w-full rounded-xl border border-slate-200 bg-brand-neutral py-1.5 pr-3 pl-8 text-xs font-medium text-slate-800 focus:border-brand-cyan focus:bg-white focus:outline-none"
              />
            </div>

            <div className="inline-flex items-center gap-1">
              {[
                { id: "all" as const, label: "Todos" },
                { id: "holter" as const, label: "Holter" },
                { id: "mapa" as const, label: "MAPA" },
              ].map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => setTypeFilter(tf.id)}
                  className={`rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
                    typeFilter === tf.id
                      ? "bg-brand-cyan text-white"
                      : "border border-slate-200 bg-white text-brand-navy hover:bg-brand-cyan-soft"
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>

            {viewMode !== "lista" ? (
              <select
                value={dayStatusFilter}
                onChange={(e) => setDayStatusFilter(e.target.value as DayStatusFilter)}
                aria-label="Filtrar disponibilidad en fecha"
                className="rounded-xl border border-slate-200 bg-brand-neutral px-2.5 py-1.5 text-xs font-bold text-slate-700 focus:border-brand-cyan focus:outline-none"
              >
                <option value="all">Todos los estados</option>
                <option value="available">Disponible (en fecha)</option>
                <option value="occupied">Ocupado (en fecha)</option>
              </select>
            ) : (
              <div className="flex items-center gap-1">
                {[
                  { id: "all" as const, label: "Todas" },
                  { id: "today" as const, label: "Hoy" },
                  { id: "next7" as const, label: "7 días" },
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
            )}
          </div>
        </div>
      </div>

      {/* ==================== VISTA 1: CRONOGRAMA (MATRIZ / GANTT) ==================== */}
      {viewMode === "cronograma" && (
        <div className="hc-card hc-screen-enter overflow-hidden rounded-3xl">
          <div className="hc-grad-navy-soft flex flex-col gap-3 border-b border-brand-navy-border/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTimelineStart((prev) => addDaysYmd(prev, -7))}
                className="rounded-xl border border-brand-navy-border bg-white p-2 text-brand-navy transition hover:bg-brand-navy hover:text-white"
                title="Semana anterior"
                aria-label="Semana anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <h3 className="min-w-[190px] text-center font-heading text-xs font-bold capitalize text-brand-navy sm:text-sm">
                {formatYmdShort(timelineDays[0])} —{" "}
                {formatYmdShort(timelineDays[timelineDays.length - 1], true)}
              </h3>
              <button
                type="button"
                onClick={() => setTimelineStart((prev) => addDaysYmd(prev, 7))}
                className="rounded-xl border border-brand-navy-border bg-white p-2 text-brand-navy transition hover:bg-brand-navy hover:text-white"
                title="Semana siguiente"
                aria-label="Semana siguiente"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-emerald-400 bg-emerald-100" />
                Disponible
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="hc-grad-navy h-3 w-3 rounded" />
                Agendado
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="hc-grad-burgundy h-3 w-3 rounded" />
                Entregado
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-emerald-300 bg-emerald-50" />
                Devuelto
              </span>
              <select
                value={timelineDaysCount}
                onChange={(e) => setTimelineDaysCount(Number(e.target.value))}
                aria-label="Cantidad de días en cronograma"
                className="rounded-lg border border-brand-navy-border bg-white px-2 py-1 text-xs font-bold text-brand-navy"
              >
                <option value={7}>7 días</option>
                <option value={14}>14 días</option>
                <option value={21}>21 días</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-brand-neutral">
                  <th className="sticky left-0 z-20 min-w-[210px] border-r border-slate-200 bg-brand-neutral px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-brand-navy shadow-[2px_0_6px_-2px_rgba(12,70,141,0.1)]">
                    Dispositivo Médico
                  </th>
                  {timelineDays.map((dISO) => {
                    const dt = fromYmd(dISO);
                    const isToday = dISO === todayYmd;
                    const isQuery = dISO === selectedDate;
                    const isWeekend = dt.getDay() === 0 || dt.getDay() === 6;
                    const weekday = new Intl.DateTimeFormat("es-EC", { weekday: "short" })
                      .format(dt)
                      .replace(".", "");
                    return (
                      <th
                        key={dISO}
                        className={`min-w-[68px] border-r border-slate-100 px-1.5 py-2.5 text-center ${
                          isQuery
                            ? "bg-brand-cyan-soft text-brand-navy ring-1 ring-inset ring-brand-cyan-border"
                            : isWeekend
                              ? "bg-slate-100/80 text-slate-500"
                              : "text-slate-600"
                        }`}
                      >
                        <div className="text-[10px] font-bold uppercase">{weekday}</div>
                        <div className="mt-0.5 flex items-center justify-center gap-1 text-sm font-bold">
                          <span>{dt.getDate()}</span>
                          {isToday && (
                            <span
                              className="hc-live-dot h-1.5 w-1.5 rounded-full bg-brand-cyan"
                              title="Hoy"
                            />
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDevices.length === 0 ? (
                  <tr>
                    <td
                      colSpan={timelineDays.length + 1}
                      className="px-6 py-12 text-center text-sm font-medium text-slate-500"
                    >
                      No se encontraron dispositivos con los filtros seleccionados.
                    </td>
                  </tr>
                ) : (
                  filteredDevices.map((dev) => (
                    <tr key={dev.id} className="transition hover:bg-brand-navy-soft/30">
                      <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-3 shadow-[2px_0_6px_-2px_rgba(12,70,141,0.08)]">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-heading text-xs font-bold text-slate-900 sm:text-sm">
                              {dev.name}
                            </p>
                            <div className="mt-0.5 flex items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                  dev.deviceType === "holter"
                                    ? "bg-brand-navy-soft text-brand-navy"
                                    : "bg-brand-cyan-soft text-brand-cyan-dark"
                                }`}
                              >
                                {dev.code}
                              </span>
                              <span className="tabular-clock text-[10px] font-semibold text-emerald-700">
                                {formatMoney(dev.defaultPrice)}/d
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {timelineDays.map((dISO) => {
                        const activeBooking = getActiveBookingOnDate(dev.id, dISO);
                        const returnedBooking = !activeBooking
                          ? getReturnedBookingOnDate(dev.id, dISO)
                          : null;
                        const isQuery = dISO === selectedDate;
                        const cellBg = isQuery ? "bg-brand-cyan-soft/35" : "";

                        if (activeBooking) {
                          const isDelivered = activeBooking.status === "entregado";
                          return (
                            <td key={dISO} className={`border-r border-slate-100 p-1.5 ${cellBg}`}>
                              <button
                                type="button"
                                onClick={() => setDetailBookingId(activeBooking.id)}
                                title={`${isDelivered ? "Entregado" : "Agendado"}: ${activeBooking.patientName} · Comp. #${activeBooking.receiptNumber}`}
                                className={`flex h-9 w-full items-center justify-center overflow-hidden rounded-xl px-1.5 text-white shadow-2xs transition hover:brightness-110 active:scale-95 ${
                                  isDelivered ? "hc-grad-burgundy" : "hc-grad-navy"
                                }`}
                              >
                                <span className="truncate text-[10px] font-bold">
                                  {shortPatientLabel(activeBooking.patientName)}
                                </span>
                              </button>
                            </td>
                          );
                        }

                        if (returnedBooking && dISO < todayYmd) {
                          return (
                            <td key={dISO} className={`border-r border-slate-100 p-1.5 ${cellBg}`}>
                              <button
                                type="button"
                                onClick={() => setDetailBookingId(returnedBooking.id)}
                                title={`Devuelto: ${returnedBooking.patientName} · #${returnedBooking.receiptNumber}`}
                                className="flex h-9 w-full items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-700 transition hover:bg-emerald-100"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          );
                        }

                        return (
                          <td key={dISO} className={`border-r border-slate-100 p-1.5 ${cellBg}`}>
                            <button
                              type="button"
                              disabled={!canManageHolter}
                              onClick={() => canManageHolter && openNewBooking(dev.id, dISO)}
                              title={
                                canManageHolter
                                  ? `Disponible el ${dISO} — clic para agendar ${dev.code}`
                                  : `Disponible el ${dISO}`
                              }
                              className="group flex h-9 w-full items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-50/60 text-emerald-700 transition hover:border-emerald-400 hover:bg-emerald-100 disabled:cursor-default disabled:hover:bg-emerald-50/60"
                            >
                              {canManageHolter && (
                                <Plus className="h-3.5 w-3.5 opacity-0 transition group-hover:opacity-100" />
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== VISTA 2: CALENDARIO MENSUAL + PANEL LATERAL ==================== */}
      {viewMode === "calendario" && (
        <div className="hc-screen-enter grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Calendario */}
          <div className="hc-card flex flex-col overflow-hidden rounded-3xl xl:col-span-8">
            <div className="hc-grad-navy-soft flex items-center justify-between border-b border-brand-navy-border/70 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (calendarMonth === 0) {
                      setCalendarMonth(11);
                      setCalendarYear((y) => y - 1);
                    } else {
                      setCalendarMonth((m) => m - 1);
                    }
                  }}
                  aria-label="Mes anterior"
                  className="rounded-xl border border-brand-navy-border bg-white p-2 text-brand-navy hover:bg-brand-navy hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <h3 className="min-w-[160px] text-center font-heading text-sm font-bold capitalize text-brand-navy sm:text-base">
                  {calendarData.label}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    if (calendarMonth === 11) {
                      setCalendarMonth(0);
                      setCalendarYear((y) => y + 1);
                    } else {
                      setCalendarMonth((m) => m + 1);
                    }
                  }}
                  aria-label="Mes siguiente"
                  className="rounded-xl border border-brand-navy-border bg-white p-2 text-brand-navy hover:bg-brand-navy hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <p className="hidden text-xs text-slate-500 sm:block">
                Haz clic en un día para ver equipos ocupados y disponibles
              </p>
            </div>

            <div className="grid grid-cols-7 border-b border-slate-200 bg-brand-neutral py-2 text-center text-[11px] font-bold uppercase text-slate-500">
              {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            <div className="grid flex-1 auto-rows-fr grid-cols-7 divide-x divide-y divide-slate-100">
              {Array.from({ length: calendarData.startOffset }).map((_, i) => (
                <div key={`empty-${i}`} className="min-h-[78px] bg-slate-50/70 sm:min-h-[92px]" />
              ))}

              {calendarData.days.map((dISO) => {
                const dayNum = Number(dISO.slice(8, 10));
                const isToday = dISO === todayYmd;
                const isSelected = dISO === selectedDate;

                let occCount = 0;
                let availCount = 0;
                for (const dev of filteredDevices) {
                  if (getActiveBookingOnDate(dev.id, dISO)) occCount += 1;
                  else availCount += 1;
                }

                return (
                  <button
                    key={dISO}
                    type="button"
                    onClick={() => setSelectedDate(dISO)}
                    className={`flex min-h-[78px] flex-col justify-between p-2 text-left transition hover:bg-brand-cyan-soft/45 sm:min-h-[92px] ${
                      isSelected
                        ? "bg-brand-cyan-soft/60 ring-2 ring-inset ring-brand-cyan"
                        : "bg-white"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                          isToday ? "hc-grad-burgundy text-white" : "text-slate-700"
                        }`}
                      >
                        {dayNum}
                      </span>
                    </div>
                    <div className="mt-1 w-full space-y-1">
                      {occCount > 0 && (
                        <div className="truncate rounded-md border border-brand-burgundy-border bg-brand-burgundy-soft px-1.5 py-0.5 text-[10px] font-bold text-brand-burgundy">
                          {occCount} ocup.
                        </div>
                      )}
                      <div className="truncate rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                        {availCount} disp.
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Panel lateral del día seleccionado */}
          <div className="hc-card flex max-h-[740px] flex-col overflow-hidden rounded-3xl xl:col-span-4">
            <div className="hc-grad-navy flex items-center justify-between border-b-2 border-brand-gold px-5 py-3.5 text-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-brand-gold-soft">
                  Resumen del día
                </p>
                <h4 className="font-heading text-sm font-bold capitalize">
                  {formatYmdFriendly(selectedDate)}
                </h4>
              </div>
              {canManageHolter && (
                <button
                  type="button"
                  onClick={() => openNewBooking(undefined, selectedDate)}
                  className="rounded-xl bg-brand-gold px-3 py-1.5 text-xs font-bold text-brand-burgundy shadow-xs transition hover:brightness-105"
                >
                  + Agendar
                </button>
              )}
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-4">
              {/* Ocupados en la fecha */}
              {(() => {
                const occList = filteredDevices
                  .map((dev) => ({ dev, booking: getActiveBookingOnDate(dev.id, selectedDate) }))
                  .filter(
                    (x): x is { dev: MonitoringDevice; booking: DeviceBooking } =>
                      Boolean(x.booking)
                  );
                const availList = filteredDevices.filter(
                  (dev) => !getActiveBookingOnDate(dev.id, selectedDate)
                );

                return (
                  <>
                    <div>
                      <h5 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-burgundy">
                        <span className="h-2 w-2 rounded-full bg-brand-burgundy" />
                        Ocupados ({occList.length})
                      </h5>
                      {occList.length === 0 ? (
                        <p className="text-xs italic text-slate-400">
                          No hay equipos ocupados este día.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {occList.map(({ dev, booking }) => (
                            <button
                              key={booking.id}
                              type="button"
                              onClick={() => setDetailBookingId(booking.id)}
                              className="w-full rounded-2xl border border-brand-burgundy-border bg-brand-burgundy-soft/60 p-3 text-left transition hover:border-brand-burgundy"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-heading text-xs font-bold text-slate-900">
                                  {dev.name}
                                </p>
                                <span className="rounded-md border border-brand-burgundy-border bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand-burgundy">
                                  {dev.code}
                                </span>
                              </div>
                              <p className="mt-1 text-xs font-semibold text-slate-700">
                                {booking.patientName} · {booking.scheduledTime}
                              </p>
                              <p className="mt-0.5 text-[10px] text-slate-500">
                                Comp. #{booking.receiptNumber} · {formatMoney(booking.amount)} ·{" "}
                                <strong className="uppercase">{booking.status}</strong>
                              </p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <h5 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" />
                        Disponibles ({availList.length})
                      </h5>
                      {availList.length === 0 ? (
                        <p className="text-xs italic text-slate-400">
                          Todos los equipos filtrados están ocupados este día.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {availList.map((dev) => (
                            <div
                              key={dev.id}
                              className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/55 p-3"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-slate-800">
                                  {dev.name}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {dev.code} · {formatMoney(dev.defaultPrice)}/día
                                </p>
                              </div>
                              {canManageHolter && (
                                <button
                                  type="button"
                                  onClick={() => openNewBooking(dev.id, selectedDate)}
                                  className="shrink-0 rounded-xl border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-800 transition hover:bg-emerald-100"
                                >
                                  Agendar
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ==================== VISTA 3: TARJETAS (ESTADO DEL DÍA) ==================== */}
      {viewMode === "equipos" && (
        <div className="hc-screen-enter space-y-3">
          <div className="flex items-center justify-between px-1">
            <p className="text-xs text-slate-600 sm:text-sm">
              Disponibilidad para el{" "}
              <strong className="capitalize text-brand-navy">
                {formatYmdFriendly(selectedDate)}
              </strong>
            </p>
            <span className="text-xs font-semibold text-slate-500">
              {filteredDevices.length} equipo(s)
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {filteredDevices.map((dev, idx) => {
              const bookingOnDate = getActiveBookingOnDate(dev.id, selectedDate);
              const upcoming = bookings
                .filter(
                  (b) =>
                    b.deviceId === dev.id &&
                    b.status === "agendado" &&
                    b.scheduledDate >= selectedDate
                )
                .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));

              return (
                <div
                  key={dev.id}
                  style={{ "--stagger-i": idx } as CSSProperties}
                  className="hc-card hc-card-hover hc-stagger-item flex flex-col justify-between rounded-3xl p-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-bold uppercase ${
                          dev.deviceType === "holter"
                            ? "bg-brand-navy-soft text-brand-navy"
                            : "bg-brand-cyan-soft text-brand-cyan-dark"
                        }`}
                      >
                        {dev.deviceType === "holter" ? (
                          <Activity className="h-3.5 w-3.5" />
                        ) : (
                          <HeartPulse className="h-3.5 w-3.5" />
                        )}
                        {dev.code}
                      </span>
                      <span className="tabular-clock text-xs font-bold text-emerald-700">
                        {formatMoney(dev.defaultPrice)}/día
                      </span>
                    </div>
                    <h3 className="mt-2 font-heading text-sm font-bold text-slate-900">
                      {dev.name}
                    </h3>

                    {bookingOnDate ? (
                      <div className="hc-grad-burgundy-soft mt-3 rounded-2xl border border-brand-burgundy-border p-3 text-xs">
                        <p className="text-[10px] font-bold uppercase text-brand-burgundy">
                          {bookingOnDate.status === "entregado"
                            ? "Entregado en uso"
                            : "Agendado en esta fecha"}
                        </p>
                        <p className="mt-0.5 font-bold text-slate-900">
                          {bookingOnDate.patientName}
                        </p>
                        <p className="text-[11px] text-slate-600">
                          {bookingOnDate.scheduledDate} → {bookingOnDate.returnDate} · #
                          {bookingOnDate.receiptNumber}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailBookingId(bookingOnDate.id)}
                            className="rounded-lg border border-brand-burgundy-border bg-white px-2.5 py-1 text-[11px] font-bold text-brand-burgundy hover:bg-brand-burgundy hover:text-white"
                          >
                            Ver detalle
                          </button>
                          {bookingOnDate.phone && (
                            <a
                              href={`tel:${bookingOnDate.phone}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200"
                            >
                              <Phone className="h-3 w-3" />
                              Llamar
                            </a>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="hc-grad-emerald-soft mt-3 rounded-2xl border border-emerald-200 p-2.5 text-xs font-bold text-emerald-800">
                        Disponible el {formatYmdShort(selectedDate)}
                      </div>
                    )}

                    <div className="mt-3 space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Próximas citas ({upcoming.length})
                      </p>
                      {upcoming.length === 0 ? (
                        <p className="text-xs text-slate-400">Sin agenda pendiente.</p>
                      ) : (
                        upcoming.slice(0, 3).map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => setDetailBookingId(u.id)}
                            className="flex w-full items-center justify-between gap-2 rounded-xl bg-brand-neutral px-2.5 py-1.5 text-left text-[11px] transition hover:bg-brand-navy-soft"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-bold text-slate-800">{u.patientName}</p>
                              <p className="text-[10px] text-slate-500">
                                {u.scheduledDate} {u.scheduledTime} · #{u.receiptNumber}
                              </p>
                            </div>
                            <span className="shrink-0 font-bold text-brand-navy">Ver</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>

                  {canManageHolter && (
                    <button
                      type="button"
                      onClick={() => openNewBooking(dev.id, selectedDate)}
                      className="hc-btn-navy mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold text-white"
                    >
                      <Plus className="h-3.5 w-3.5 text-brand-gold" />
                      Agendar {dev.code}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== VISTA 4: LISTA CONTABLE POR FECHA ==================== */}
      {viewMode === "lista" &&
        (groupedByDate.length === 0 ? (
          <div className="hc-card rounded-3xl border-dashed px-6 py-12 text-center">
            <p className="text-sm font-bold text-slate-600">
              No hay agendamientos de Holter o MAPA con este filtro.
            </p>
            {canManageHolter && (
              <button
                type="button"
                onClick={() => openNewBooking()}
                className="hc-btn-burgundy mt-3 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white"
              >
                <Plus className="h-4 w-4 text-brand-gold" />
                Agendar primer paciente
              </button>
            )}
          </div>
        ) : (
          <div className="hc-screen-enter space-y-4">
            {groupedByDate.map(([dateStr, items]) => {
              const dayTotal = items
                .filter((i) => i.status !== "cancelado")
                .reduce((s, i) => s + i.amount, 0);
              return (
                <div key={dateStr} className="hc-card overflow-hidden rounded-3xl">
                  <div className="hc-grad-navy-soft flex flex-wrap items-center justify-between gap-2 border-b border-brand-navy-border/60 px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-brand-navy" />
                      <span className="font-heading text-sm font-bold capitalize text-slate-800">
                        {formatYmdFriendly(dateStr)}
                      </span>
                      {dateStr === todayYmd && (
                        <span className="hc-grad-burgundy rounded-full px-2 py-0.5 text-[10px] font-bold text-white">
                          HOY
                        </span>
                      )}
                      <span className="text-xs font-semibold text-slate-500">
                        · {items.length} cita(s)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="hc-grad-gold-soft tabular-clock rounded-xl border border-brand-gold-border px-3 py-1 text-xs font-bold text-brand-burgundy">
                        Total día: {formatMoney(dayTotal)}
                      </span>
                      {canManageHolter && (
                        <button
                          type="button"
                          onClick={() => openNewBooking(undefined, dateStr)}
                          className="inline-flex items-center gap-1 rounded-xl border border-brand-navy-border bg-white px-2.5 py-1 text-xs font-bold text-brand-navy hover:bg-brand-navy-soft"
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
                        <tr className="border-b border-slate-100 bg-brand-neutral text-[11px] font-bold uppercase text-slate-500">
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
                            className={`transition hover:bg-brand-navy-soft/35 ${
                              b.status === "cancelado" ? "bg-brand-burgundy-soft/30 opacity-60" : ""
                            }`}
                          >
                            <td className="whitespace-nowrap px-4 py-3">
                              <span className="font-mono font-bold text-slate-800">
                                {b.scheduledTime}
                              </span>
                              <div className="mt-1 flex items-center gap-1">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    b.deviceType === "holter"
                                      ? "bg-brand-navy-soft text-brand-navy"
                                      : "bg-brand-cyan-soft text-brand-cyan-dark"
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
                              <button
                                type="button"
                                onClick={() => setDetailBookingId(b.id)}
                                className="text-left font-bold text-slate-900 hover:text-brand-navy hover:underline"
                              >
                                {b.patientName}
                              </button>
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
                            <td className="tabular-clock whitespace-nowrap px-4 py-3 text-right text-sm font-bold text-slate-800">
                              {formatMoney(b.amount)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-bold uppercase text-slate-700">
                              {b.recordedByName}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-center">
                              <div className="inline-flex flex-wrap items-center justify-center gap-1">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${statusBadge(b.status)}`}
                                >
                                  {b.status}
                                </span>
                                {canManageHolter && b.status === "agendado" && (
                                  <button
                                    type="button"
                                    onClick={() => onUpdateStatus(b.id, "entregado")}
                                    className="rounded-lg border border-brand-gold-border bg-brand-gold-soft px-2 py-1 text-[10px] font-bold text-brand-burgundy hover:bg-brand-gold/40"
                                  >
                                    Entregar
                                  </button>
                                )}
                                {canManageHolter &&
                                  (b.status === "agendado" || b.status === "entregado") && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => onUpdateStatus(b.id, "devuelto")}
                                        className="inline-flex items-center gap-0.5 rounded-lg border border-emerald-300 bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-900 hover:bg-emerald-200"
                                      >
                                        <CheckCircle2 className="h-3 w-3" />
                                        Devuelto
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onUpdateStatus(b.id, "cancelado")}
                                        title="Anular agenda"
                                        className="rounded-lg p-1 text-slate-400 hover:bg-brand-burgundy-soft hover:text-brand-burgundy"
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
        ))}

      {/* ==================== MODAL: DETALLE RÁPIDO DE RESERVA ==================== */}
      {detailBooking && (
        <div className="hc-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs">
          <div className="hc-modal-in w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
            <div
              className={`flex items-center justify-between border-b-2 border-brand-gold px-5 py-4 text-white ${
                detailBooking.status === "entregado" ? "hc-grad-burgundy" : "hc-grad-navy"
              }`}
            >
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-brand-gold-soft">
                  Detalle de Reserva · {detailBooking.deviceCode}
                </p>
                <h3 className="font-heading text-base font-bold">{detailBooking.patientName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailBookingId(null)}
                className="rounded-xl p-1.5 text-white/80 hover:bg-white/15"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3.5 p-5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Dispositivo</p>
                  <p className="font-heading text-sm font-bold text-slate-900">
                    {detailBooking.deviceName} ({detailBooking.deviceCode})
                  </p>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusBadge(detailBooking.status)}`}
                >
                  {detailBooking.status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-200 bg-brand-neutral p-3">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400">Inicio</span>
                  <p className="font-bold text-slate-900">
                    {detailBooking.scheduledDate} · {detailBooking.scheduledTime}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400">Devolución</span>
                  <p className="font-bold text-slate-900">{detailBooking.returnDate}</p>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400">Cédula</span>
                  <p className="font-semibold text-slate-800">
                    {detailBooking.documentId || "No registrada"}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400">Teléfono</span>
                  <p className="font-semibold text-slate-800">
                    {detailBooking.phone ? (
                      <a
                        href={`tel:${detailBooking.phone}`}
                        className="inline-flex items-center gap-1 text-brand-navy hover:underline"
                      >
                        <Phone className="h-3 w-3" />
                        {detailBooking.phone}
                      </a>
                    ) : (
                      "Sin teléfono"
                    )}
                  </p>
                </div>
              </div>

              <div className="hc-grad-gold-soft flex items-center justify-between rounded-2xl border border-brand-gold-border px-3.5 py-2.5">
                <div>
                  <p className="text-[10px] font-bold uppercase text-brand-gold-dark">
                    Comprobante #{detailBooking.receiptNumber}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-700">
                    Registrado por: <strong className="uppercase">{detailBooking.recordedByName}</strong>
                  </p>
                </div>
                <span className="tabular-clock font-heading text-base font-bold text-brand-burgundy">
                  {formatMoney(detailBooking.amount)}
                </span>
              </div>

              {detailBooking.requestingDoctor && (
                <p className="text-slate-600">
                  <strong>Médico solicitante:</strong> {detailBooking.requestingDoctor}
                </p>
              )}
              {detailBooking.notes && (
                <p className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 italic text-slate-600">
                  {detailBooking.notes}
                </p>
              )}

              {canManageHolter && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {detailBooking.status === "agendado" && (
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(detailBooking.id, "entregado")}
                        className="hc-btn-navy rounded-xl px-3 py-2 text-xs font-bold text-white"
                      >
                        Entregar equipo
                      </button>
                    )}
                    {(detailBooking.status === "agendado" ||
                      detailBooking.status === "entregado") && (
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(detailBooking.id, "devuelto")}
                        className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-100 px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-200"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Marcar devuelto
                      </button>
                    )}
                    {detailBooking.status === "devuelto" && (
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(detailBooking.id, "entregado")}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reabrir préstamo
                      </button>
                    )}
                  </div>
                  {(detailBooking.status === "agendado" ||
                    detailBooking.status === "entregado") && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateStatus(detailBooking.id, "cancelado");
                        setDetailBookingId(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-brand-burgundy-border bg-brand-burgundy-soft px-3 py-2 text-xs font-bold text-brand-burgundy hover:bg-brand-burgundy hover:text-white"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Cancelar
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: NUEVO AGENDAMIENTO HOLTER / MAPA ==================== */}
      {bookingModalOpen && (
        <div className="hc-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-xs sm:items-center sm:p-5">
          <div className="hc-modal-in flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-brand-white shadow-2xl sm:rounded-3xl">
            <div className="hc-grad-navy flex items-center justify-between border-b-2 border-brand-gold px-6 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <Activity className="h-5 w-5 text-brand-gold" />
                <div>
                  <h3 className="font-heading text-base font-bold">
                    Agendar Préstamo de Holter / MAPA
                  </h3>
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
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-brand-navy-border/70 bg-brand-navy-soft/45 p-4 sm:grid-cols-12">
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
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-brand-cyan-border/80 bg-brand-cyan-soft/40 p-4 sm:grid-cols-12">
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
                      const busy = formDate
                        ? findDeviceConflict(d.id, formDate, effectiveReturnDate)
                        : null;
                      return (
                        <option key={d.id} value={d.id}>
                          {d.code} — {d.name} (${d.defaultPrice})
                          {busy
                            ? ` · [OCUPADO ${busy.scheduledDate}→${busy.returnDate}]`
                            : " · Disponible"}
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
                  <div className="rounded-xl border-2 border-brand-burgundy bg-brand-burgundy-soft px-3.5 py-2.5 text-xs font-bold text-brand-burgundy sm:col-span-12">
                    Agendamiento bloqueado: la fecha de devolución no puede ser anterior a la fecha agendada.
                  </div>
                )}

                {conflictingBooking && (
                  <div className="space-y-2 rounded-xl border-2 border-brand-burgundy bg-brand-burgundy-soft px-3.5 py-3 text-xs text-brand-burgundy sm:col-span-12">
                    <p className="font-bold uppercase">
                      Agendamiento bloqueado — Dispositivo ocupado en este rango de fechas
                    </p>
                    <p className="font-semibold text-slate-800">
                      <strong>{conflictingBooking.deviceCode}</strong> ya está{" "}
                      <strong>{conflictingBooking.status}</strong> del{" "}
                      <strong>{conflictingBooking.scheduledDate}</strong> al{" "}
                      <strong>{conflictingBooking.returnDate}</strong> con el paciente{" "}
                      <strong>{conflictingBooking.patientName}</strong> (Comp. #
                      {conflictingBooking.receiptNumber}).
                    </p>
                    {availableAlternativeDevices.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[11px] font-bold">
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
                            className="rounded-lg border border-emerald-300 bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-950 hover:bg-emerald-200"
                          >
                            Cambiar a {alt.code}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] font-bold">
                        No hay otros equipos del mismo tipo libres en ese rango. Selecciona otras fechas o marca la devolución previa.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 3. Contabilidad (Comprobante + Valor + Usuario) */}
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 sm:grid-cols-12">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-900 sm:col-span-12">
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
                    className="w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 font-mono text-sm font-bold"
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
                    className="w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm font-bold"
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
                className="hc-btn-burgundy w-full rounded-xl py-3.5 font-heading text-sm font-bold uppercase text-white disabled:cursor-not-allowed disabled:opacity-45"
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

      {/* ==================== MODAL: CONFIGURAR EQUIPOS HOLTER / MAPA ==================== */}
      {configOpen && (
        <div className="hc-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="hc-modal-in flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-brand-navy-border/60 bg-white shadow-2xl">
            <div className="hc-grad-navy flex items-center justify-between border-b-2 border-brand-gold px-6 py-4 text-white">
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
                className="grid grid-cols-1 gap-2.5 rounded-2xl border border-brand-navy-border bg-brand-navy-soft/50 p-4 sm:grid-cols-12"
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
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold uppercase"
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
                    className="hc-btn-navy flex h-9 w-full items-center justify-center rounded-xl text-white"
                    title="Agregar equipo"
                  >
                    <Plus className="h-4 w-4 text-brand-gold" />
                  </button>
                </div>
              </form>

              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                {devices.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                    <div>
                      <p className="text-sm font-bold text-slate-800">
                        {d.code} · <span className="font-semibold text-slate-600">{d.name}</span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {d.deviceType === "holter" ? "Holter ECG" : "MAPA Presión"} · Tarifa:{" "}
                        {formatMoney(d.defaultPrice)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveDevice(d.id)}
                      className="rounded-lg border border-brand-burgundy-border bg-brand-burgundy-soft p-1.5 text-brand-burgundy hover:bg-brand-burgundy hover:text-white"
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
