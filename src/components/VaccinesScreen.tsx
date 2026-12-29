"use client";

import { useMemo, useState } from "react";
import {
  Ban,
  BellRing,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  List,
  Phone,
  Plus,
  Receipt,
  Search,
  Settings2,
  Syringe,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type {
  NewVaccineAssignmentInput,
  Operator,
  VaccineAssignment,
  VaccineCatalogItem,
  VaccineStatus,
} from "@/types/hospital";
import { formatMoney } from "@/lib/time";
import { exportVaccineAssignmentsXlsx } from "@/lib/excel-export";
import { OperatorSelect } from "@/components/OperatorSelect";

interface VaccinesScreenProps {
  catalog: VaccineCatalogItem[];
  assignments: VaccineAssignment[];
  operators: Operator[];
  defaultUser: string;
  canManageVaccines: boolean;
  onAddCatalogItem: (input: {
    name: string;
    defaultDoses: number;
    doseIntervalDays: number;
    doseIntervalsDays?: number[];
    defaultPrice: number;
  }) => void;
  onUpdateCatalogItem: (
    id: string,
    patch: {
      defaultDoses: number;
      doseIntervalDays: number;
      doseIntervalsDays: number[];
      defaultPrice: number;
    }
  ) => void;
  onRemoveCatalogItem: (id: string) => void;
  onAddAssignment: (input: NewVaccineAssignmentInput) => void;
  onUpdateStatus: (id: string, status: VaccineStatus) => void;
}

type IntervalUnit = "days" | "weeks" | "months";

interface UpcomingReminder {
  id: string;
  sourceAssignmentId: string;
  kind: "scheduled" | "pending_next";
  vaccineId: string | null;
  vaccineName: string;
  patientName: string;
  documentId: string;
  phone: string;
  doseNumber: number;
  totalDoses: number;
  dueDate: string; // YYYY-MM-DD
  dueTime: string;
  receiptNumber?: string;
  amount?: number;
  recordedByName?: string;
  daysUntilDue: number;
}

function toYmd(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return "";
  return toYmd(new Date(y, m - 1, d + days));
}

function diffDaysYmd(fromYmd: string, toDateYmd: string): number {
  const [y1, m1, d1] = fromYmd.split("-").map(Number);
  const [y2, m2, d2] = toDateYmd.split("-").map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 0;
  const ms1 = Date.UTC(y1, m1 - 1, d1);
  const ms2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((ms2 - ms1) / 86_400_000);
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

function getIntervalForDose(cat: VaccineCatalogItem | undefined, doseNumber: number): number {
  if (!cat) return 30;
  const idx = Math.max(0, doseNumber - 1);
  if (cat.doseIntervalsDays && cat.doseIntervalsDays.length > idx) {
    return cat.doseIntervalsDays[idx];
  }
  return cat.doseIntervalDays;
}

function intervalToDays(amount: number, unit: IntervalUnit): number {
  const safe = Math.max(0, Math.round(amount || 0));
  if (unit === "weeks") return safe * 7;
  if (unit === "months") return safe * 30;
  return safe;
}

function formatIntervalLabel(days: number): string {
  if (days <= 0) return "Sin siguiente dosis";
  if (days % 30 === 0 && days >= 30) {
    const months = days / 30;
    return `${days} días (${months} ${months === 1 ? "mes" : "meses"})`;
  }
  if (days % 7 === 0 && days >= 7 && days < 60) {
    const weeks = days / 7;
    return `${days} días (${weeks} ${weeks === 1 ? "semana" : "semanas"})`;
  }
  return `${days} días`;
}

export function VaccinesScreen({
  catalog,
  assignments,
  operators,
  defaultUser,
  canManageVaccines,
  onAddCatalogItem,
  onUpdateCatalogItem,
  onRemoveCatalogItem,
  onAddAssignment,
  onUpdateStatus,
}: VaccinesScreenProps) {
  const todayYmd = useMemo(() => toYmd(new Date()), []);
  const [viewMode, setViewMode] = useState<"fecha" | "proximos" | "paciente">("fecha");
  const [dateScope, setDateScope] = useState<"all" | "today" | "next7" | "day">("all");
  const [selectedDate, setSelectedDate] = useState(todayYmd);
  const [vaccineFilter, setVaccineFilter] = useState("all");
  const [query, setQuery] = useState("");

  // Modal de asignación de vacuna
  const [modalOpen, setModalOpen] = useState(false);
  const [formVaccineId, setFormVaccineId] = useState("");
  const [formCustomVaccine, setFormCustomVaccine] = useState("");
  const [formPatient, setFormPatient] = useState("");
  const [formDocId, setFormDocId] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formDoseNum, setFormDoseNum] = useState("1");
  const [formTotalDoses, setFormTotalDoses] = useState("1");
  const [formDate, setFormDate] = useState(todayYmd);
  const [formTime, setFormTime] = useState("09:00");
  const [formIntervalValue, setFormIntervalValue] = useState("30");
  const [formIntervalUnit, setFormIntervalUnit] = useState<IntervalUnit>("days");
  const [formNextDate, setFormNextDate] = useState("");
  const [formStatus, setFormStatus] = useState<VaccineStatus>("agendada");
  const [formLot, setFormLot] = useState("");
  const [formReceipt, setFormReceipt] = useState("");
  const [formAmount, setFormAmount] = useState("25");
  const [formOperator, setFormOperator] = useState(defaultUser || "");
  const [formNotes, setFormNotes] = useState("");

  // Modal de configuración del catálogo de vacunas (con tiempos por cada dosis + edición)
  const [configOpen, setConfigOpen] = useState(false);
  const [newVacName, setNewVacName] = useState("");
  const [newVacDoses, setNewVacDoses] = useState("3");
  const [newVacIntervals, setNewVacIntervals] = useState<string[]>(["30", "150"]);
  const [newVacPrice, setNewVacPrice] = useState("30");

  // Edición de una vacuna existente
  const [editingVacId, setEditingVacId] = useState<string | null>(null);
  const [editVacDoses, setEditVacDoses] = useState("3");
  const [editVacIntervals, setEditVacIntervals] = useState<string[]>([]);
  const [editVacPrice, setEditVacPrice] = useState("30");

  const activeCatalog = useMemo(() => catalog.filter((c) => c.isActive), [catalog]);

  const syncIntervalArray = (count: number, current: string[], fallback = "30"): string[] => {
    const needed = Math.max(0, count - 1);
    return Array.from({ length: needed }, (_, idx) => current[idx] ?? fallback);
  };

  const applyIntervalToNextDate = (
    dateStr: string,
    doseNum: number,
    totalDoses: number,
    intervalDays: number
  ) => {
    if (doseNum >= totalDoses || intervalDays <= 0 || !dateStr) return "";
    return addDaysYmd(dateStr, intervalDays);
  };

  const openNewModal = (prefill?: Partial<VaccineAssignment>) => {
    const chosenCat =
      (prefill?.vaccineId && activeCatalog.find((c) => c.id === prefill.vaccineId)) ||
      (prefill?.vaccineName &&
        activeCatalog.find((c) => c.name.toLowerCase() === prefill.vaccineName?.toLowerCase())) ||
      activeCatalog[0];

    const start = prefill?.scheduledDate || selectedDate || todayYmd;
    const doseNum = prefill?.doseNumber ?? 1;
    const totalDoses = prefill?.totalDoses ?? chosenCat?.defaultDoses ?? 1;
    const intervalDays = getIntervalForDose(chosenCat, doseNum);

    setFormVaccineId(chosenCat?.id ?? "__other__");
    setFormCustomVaccine(chosenCat ? "" : prefill?.vaccineName ?? "");
    setFormPatient(prefill?.patientName ?? "");
    setFormDocId(prefill?.documentId ?? "");
    setFormPhone(prefill?.phone ?? "");
    setFormDoseNum(String(doseNum));
    setFormTotalDoses(String(totalDoses));
    setFormDate(start);
    setFormTime(prefill?.scheduledTime ?? "09:00");
    setFormIntervalUnit("days");
    setFormIntervalValue(String(intervalDays));
    setFormNextDate(applyIntervalToNextDate(start, doseNum, totalDoses, intervalDays));
    setFormStatus("agendada");
    setFormLot("");
    setFormReceipt("");
    setFormAmount(chosenCat ? String(chosenCat.defaultPrice) : "0");
    setFormOperator(defaultUser || "");
    setFormNotes("");
    setModalOpen(true);
  };

  const handleSelectVaccine = (val: string) => {
    setFormVaccineId(val);
    if (val === "__other__") return;
    const found = activeCatalog.find((c) => c.id === val);
    if (!found) return;
    const dNum = Math.max(1, Number(formDoseNum) || 1);
    const intervalDays = getIntervalForDose(found, dNum);
    setFormTotalDoses(String(found.defaultDoses));
    setFormAmount(String(found.defaultPrice));
    setFormIntervalUnit("days");
    setFormIntervalValue(String(intervalDays));
    setFormNextDate(applyIntervalToNextDate(formDate, dNum, found.defaultDoses, intervalDays));
  };

  // Calcular TODOS los pacientes próximos a vacunarse (citas agendadas + próximas dosis pendientes calculadas por intervalo)
  const upcomingReminders = useMemo<UpcomingReminder[]>(() => {
    const valid = assignments.filter((a) => a.status !== "cancelada");
    const existingKeys = new Set(
      valid.map(
        (a) =>
          `${a.patientName.trim().toUpperCase()}|${a.vaccineName.trim().toUpperCase()}|${a.doseNumber}`
      )
    );

    const list: UpcomingReminder[] = [];
    for (const a of valid) {
      if (a.status === "agendada") {
        list.push({
          id: `sched-${a.id}`,
          sourceAssignmentId: a.id,
          kind: "scheduled",
          vaccineId: a.vaccineId,
          vaccineName: a.vaccineName,
          patientName: a.patientName,
          documentId: a.documentId,
          phone: a.phone,
          doseNumber: a.doseNumber,
          totalDoses: a.totalDoses,
          dueDate: a.scheduledDate,
          dueTime: a.scheduledTime,
          receiptNumber: a.receiptNumber,
          amount: a.amount,
          recordedByName: a.recordedByName,
          daysUntilDue: diffDaysYmd(todayYmd, a.scheduledDate),
        });
      }

      if (a.nextDoseDate && a.doseNumber < a.totalDoses) {
        const nextNum = a.doseNumber + 1;
        const key = `${a.patientName.trim().toUpperCase()}|${a.vaccineName.trim().toUpperCase()}|${nextNum}`;
        if (!existingKeys.has(key)) {
          list.push({
            id: `next-${a.id}`,
            sourceAssignmentId: a.id,
            kind: "pending_next",
            vaccineId: a.vaccineId,
            vaccineName: a.vaccineName,
            patientName: a.patientName,
            documentId: a.documentId,
            phone: a.phone,
            doseNumber: nextNum,
            totalDoses: a.totalDoses,
            dueDate: a.nextDoseDate,
            dueTime: a.scheduledTime || "09:00",
            daysUntilDue: diffDaysYmd(todayYmd, a.nextDoseDate),
          });
        }
      }
    }

    return list.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [assignments, todayYmd]);

  const filteredReminders = useMemo(() => {
    const q = query.trim().toLowerCase();
    const limit7 = addDaysYmd(todayYmd, 7);
    return upcomingReminders.filter((r) => {
      if (vaccineFilter !== "all" && r.vaccineName !== vaccineFilter) return false;
      if (dateScope === "today" && r.dueDate !== todayYmd) return false;
      if (dateScope === "day" && r.dueDate !== selectedDate) return false;
      if (dateScope === "next7" && (r.dueDate < todayYmd || r.dueDate > limit7)) return false;
      if (q) {
        const hay = `${r.patientName} ${r.documentId} ${r.vaccineName} ${r.receiptNumber ?? ""} ${r.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [upcomingReminders, vaccineFilter, dateScope, selectedDate, todayYmd, query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const limit7 = addDaysYmd(todayYmd, 7);
    return assignments.filter((a) => {
      if (vaccineFilter !== "all" && a.vaccineName !== vaccineFilter) return false;
      if (dateScope === "today" && a.scheduledDate !== todayYmd) return false;
      if (dateScope === "day" && a.scheduledDate !== selectedDate) return false;
      if (dateScope === "next7" && (a.scheduledDate < todayYmd || a.scheduledDate > limit7)) {
        return false;
      }
      if (q) {
        const hay = `${a.patientName} ${a.documentId} ${a.vaccineName} ${a.receiptNumber} ${a.recordedByName} ${a.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [assignments, vaccineFilter, dateScope, selectedDate, todayYmd, query]);

  // Agrupar por fecha INCLUYENDO tanto registros facturados como pacientes próximos a vacunarse (pendientes de siguiente dosis)
  const groupedByDateCombined = useMemo(() => {
    const map = new Map<
      string,
      { recorded: VaccineAssignment[]; pendingNext: UpcomingReminder[] }
    >();
    const ensure = (dateStr: string) => {
      const existing = map.get(dateStr);
      if (existing) return existing;
      const fresh = { recorded: [] as VaccineAssignment[], pendingNext: [] as UpcomingReminder[] };
      map.set(dateStr, fresh);
      return fresh;
    };

    for (const a of filtered) {
      ensure(a.scheduledDate).recorded.push(a);
    }
    for (const r of filteredReminders) {
      if (r.kind === "pending_next") {
        ensure(r.dueDate).pendingNext.push(r);
      }
    }

    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filtered, filteredReminders]);

  const groupedByPatient = useMemo(() => {
    const map = new Map<string, VaccineAssignment[]>();
    for (const a of filtered) {
      const key = a.patientName.trim().toUpperCase();
      const list = map.get(key) ?? [];
      list.push(a);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b, "es"));
  }, [filtered]);

  const summary = useMemo(() => {
    const valid = filtered.filter((a) => a.status !== "cancelada");
    const totalUsd = valid.reduce((s, a) => s + a.amount, 0);
    const aplicadas = valid.filter((a) => a.status === "aplicada").length;
    const agendadas = valid.filter((a) => a.status === "agendada").length;
    return {
      count: valid.length,
      totalUsd,
      aplicadas,
      agendadas,
      proximos: upcomingReminders.length,
    };
  }, [filtered, upcomingReminders.length]);

  const handleAssignmentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenCat = activeCatalog.find((c) => c.id === formVaccineId);
    const resolvedName =
      formVaccineId === "__other__" ? formCustomVaccine.trim() : chosenCat?.name ?? "";
    if (!resolvedName || !formPatient.trim() || !formReceipt.trim() || !formOperator.trim()) return;

    onAddAssignment({
      vaccineId: chosenCat?.id ?? null,
      vaccineName: resolvedName,
      patientName: formPatient,
      documentId: formDocId,
      phone: formPhone,
      doseNumber: Math.max(1, Number(formDoseNum) || 1),
      totalDoses: Math.max(1, Number(formTotalDoses) || 1),
      scheduledDate: formDate,
      scheduledTime: formTime,
      nextDoseDate: formNextDate || null,
      status: formStatus,
      lotNumber: formLot,
      receiptNumber: formReceipt,
      amount: Number(formAmount) || 0,
      recordedByName: formOperator,
      notes: formNotes,
    });
    setModalOpen(false);
  };

  const handleAddCatalogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVacName.trim()) return;
    const totalDoses = Math.max(1, Math.min(10, Number(newVacDoses) || 1));
    const intervalsNums = syncIntervalArray(totalDoses, newVacIntervals, "30").map((x) =>
      Math.max(0, Math.round(Number(x) || 0))
    );
    onAddCatalogItem({
      name: newVacName,
      defaultDoses: totalDoses,
      doseIntervalDays: intervalsNums[0] ?? 0,
      doseIntervalsDays: intervalsNums,
      defaultPrice: Number(newVacPrice) || 0,
    });
    setNewVacName("");
    setNewVacDoses("1");
    setNewVacIntervals([]);
    setNewVacPrice("25");
  };

  const startEditCatalog = (v: VaccineCatalogItem) => {
    setEditingVacId(v.id);
    setEditVacDoses(String(v.defaultDoses));
    setEditVacPrice(String(v.defaultPrice));
    const initIntervals = Array.from({ length: Math.max(0, v.defaultDoses - 1) }, (_, idx) =>
      String(v.doseIntervalsDays[idx] ?? v.doseIntervalDays ?? 30)
    );
    setEditVacIntervals(initIntervals);
  };

  const saveEditCatalog = (id: string) => {
    const totalDoses = Math.max(1, Math.min(10, Number(editVacDoses) || 1));
    const intervalsNums = syncIntervalArray(totalDoses, editVacIntervals, "30").map((x) =>
      Math.max(0, Math.round(Number(x) || 0))
    );
    onUpdateCatalogItem(id, {
      defaultDoses: totalDoses,
      doseIntervalDays: intervalsNums[0] ?? 0,
      doseIntervalsDays: intervalsNums,
      defaultPrice: Number(editVacPrice) || 0,
    });
    setEditingVacId(null);
  };

  const statusPill = (status: VaccineStatus) => {
    if (status === "aplicada") return "border-emerald-300 bg-emerald-100 text-emerald-900";
    if (status === "cancelada") return "border-rose-200 bg-rose-50 text-rose-600 line-through";
    return "border-violet-300 bg-violet-100 text-violet-900";
  };

  const dueBadge = (days: number) => {
    if (days < 0) {
      return {
        text: `Atrasada ${Math.abs(days)}d`,
        cls: "border-rose-300 bg-rose-100 text-rose-900",
      };
    }
    if (days === 0) {
      return {
        text: "Le toca HOY",
        cls: "border-amber-300 bg-amber-100 text-amber-950",
      };
    }
    if (days <= 7) {
      return {
        text: `En ${days} día(s)`,
        cls: "border-sky-300 bg-sky-100 text-sky-900",
      };
    }
    return {
      text: `En ${days} días`,
      cls: "border-emerald-200 bg-emerald-50 text-emerald-800",
    };
  };

  return (
    <div className="space-y-4">
      {/* Cabecera + Resumen contable */}
      <div className="rounded-3xl border border-slate-200 bg-brand-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-brand-burgundy">
              Vacunación Institucional · Tiempos entre Dosis &amp; Próximos Pacientes
            </span>
            <h2 className="mt-0.5 font-heading text-lg font-bold text-slate-900 sm:text-xl">
              Asignación de Vacunas, Esquema de Dosis y Facturación
            </h2>
            <p className="text-xs text-slate-500">
              Configura tiempos exactos entre dosis, visualiza pacientes próximos a vacunarse dentro del registro y controla cada factura.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-2xl border border-brand-gold-border bg-brand-gold-soft px-4 py-2 text-right">
              <p className="text-[10px] font-semibold uppercase text-brand-gold-dark">
                Facturado ({summary.count}) · {summary.aplicadas} aplicadas · {summary.proximos} próximos
              </p>
              <p className="tabular-clock font-heading text-lg font-bold text-brand-burgundy">
                {formatMoney(summary.totalUsd)}
              </p>
            </div>
            {canManageVaccines && (
              <button
                type="button"
                onClick={() => openNewModal()}
                className="inline-flex items-center gap-2 rounded-xl bg-brand-burgundy px-4 py-3 font-heading text-xs font-bold uppercase text-white shadow-xs transition hover:bg-brand-burgundy-dark"
              >
                <Plus className="h-4 w-4 text-brand-gold" />
                Asignar Vacuna
              </button>
            )}
            <button
              type="button"
              onClick={() => void exportVaccineAssignmentsXlsx(filtered)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-3.5 py-3 text-xs font-bold text-white transition hover:bg-brand-navy-dark"
            >
              <Download className="h-4 w-4 text-brand-cyan-border" />
              Excel Contable
            </button>
            {canManageVaccines && (
              <button
                type="button"
                onClick={() => setConfigOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-brand-gold-border bg-brand-white px-3 py-3 text-xs font-semibold text-brand-navy hover:bg-brand-gold-soft"
              >
                <Settings2 className="h-4 w-4 text-brand-gold-dark" />
                Vacunas y Tiempos ({activeCatalog.length})
              </button>
            )}
          </div>
        </div>

        {/* Controles de vista y filtros */}
        <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-xl border border-brand-navy-border bg-brand-navy-soft p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("fecha")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  viewMode === "fecha"
                    ? "bg-brand-navy text-white shadow-2xs"
                    : "text-brand-navy hover:bg-white/70"
                }`}
              >
                <List className="h-3.5 w-3.5" />
                Registro por Fecha
              </button>
              <button
                type="button"
                onClick={() => setViewMode("proximos")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  viewMode === "proximos"
                    ? "bg-brand-gold text-white shadow-2xs"
                    : "text-brand-navy hover:bg-white/70"
                }`}
              >
                <BellRing className="h-3.5 w-3.5" />
                Próximos a Vacunarse ({upcomingReminders.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode("paciente")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  viewMode === "paciente"
                    ? "bg-brand-navy text-white shadow-2xs"
                    : "text-brand-navy hover:bg-white/70"
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Por Paciente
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
              { id: "all" as const, label: "Todas" },
              { id: "today" as const, label: "Hoy" },
              { id: "next7" as const, label: "Próx. 7 días" },
            ].map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setDateScope(sc.id)}
                className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                  dateScope === sc.id
                    ? "bg-brand-cyan text-white"
                    : "bg-brand-neutral text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={vaccineFilter}
              onChange={(e) => setVaccineFilter(e.target.value)}
              className="rounded-xl border border-brand-navy-border bg-brand-navy-soft px-3 py-1.5 text-xs font-bold text-brand-navy"
            >
              <option value="all">Todas las vacunas</option>
              {activeCatalog.map((v) => (
                <option key={v.id} value={v.name}>
                  {v.name}
                </option>
              ))}
            </select>

            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar paciente, vacuna o #Comp..."
                className="w-full rounded-xl border border-slate-200 bg-brand-neutral py-1.5 pr-3 pl-8 text-xs font-medium text-slate-800 focus:border-brand-cyan focus:bg-brand-white focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* VISTA DEDICADA: PRÓXIMOS A VACUNARSE */}
      {viewMode === "proximos" ? (
        filteredReminders.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-amber-200 bg-white px-6 py-12 text-center">
            <p className="text-sm font-bold text-slate-600">
              No hay pacientes próximos a vacunarse con este filtro.
            </p>
            <button
              type="button"
              onClick={() => openNewModal()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-violet-300 bg-violet-200 px-4 py-2 text-xs font-extrabold text-violet-950 hover:bg-violet-300/80"
            >
              <Plus className="h-4 w-4" />
              Agendar paciente
            </button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-3xl border border-amber-200 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-gradient-to-r from-amber-50 via-rose-50/40 to-sky-50/60 px-5 py-3">
              <div className="flex items-center gap-2">
                <BellRing className="h-4 w-4 text-amber-700" />
                <span className="text-sm font-black text-slate-800">
                  Pacientes Próximos a Vacunarse ({filteredReminders.length})
                </span>
              </div>
              <span className="text-xs font-semibold text-slate-500">
                Incluye citas ya agendadas y próximas dosis calculadas por el tiempo entre dosis
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-extrabold uppercase text-slate-500">
                    <th className="px-4 py-2.5">Fecha Programada</th>
                    <th className="px-4 py-2.5">Paciente / Contacto</th>
                    <th className="px-4 py-2.5">Vacuna y Dosis</th>
                    <th className="px-4 py-2.5">Situación</th>
                    <th className="px-4 py-2.5">Comprobante</th>
                    <th className="px-4 py-2.5 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReminders.map((r) => {
                    const badge = dueBadge(r.daysUntilDue);
                    return (
                      <tr key={r.id} className="transition hover:bg-amber-50/30">
                        <td className="whitespace-nowrap px-4 py-3">
                          <p className="font-mono font-extrabold text-slate-800">
                            {formatYmdFriendly(r.dueDate)}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {r.dueDate} · {r.dueTime}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-extrabold text-slate-800">{r.patientName}</p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span>{r.documentId ? `CI: ${r.documentId}` : "Sin cédula"}</span>
                            {r.phone && (
                              <a
                                href={`tel:${r.phone}`}
                                className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 font-bold text-sky-800 hover:bg-sky-100"
                              >
                                <Phone className="h-3 w-3" />
                                {r.phone}
                              </a>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-extrabold text-violet-900">
                              <Syringe className="h-3 w-3" />
                              {r.vaccineName}
                            </span>
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-900">
                              Dosis {r.doseNumber}/{r.totalDoses}
                            </span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase ${badge.cls}`}
                          >
                            {badge.text}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          {r.kind === "scheduled" ? (
                            <span className="font-mono font-bold text-emerald-800">
                              #{r.receiptNumber} ({formatMoney(r.amount ?? 0)})
                            </span>
                          ) : (
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              Pendiente de facturar
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-center">
                          {canManageVaccines && (r.kind === "scheduled" ? (
                            <button
                              type="button"
                              onClick={() => onUpdateStatus(r.sourceAssignmentId, "aplicada")}
                              className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-100 px-3 py-1.5 text-[11px] font-extrabold text-emerald-950 hover:bg-emerald-200"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Marcar Aplicada
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                openNewModal({
                                  vaccineId: r.vaccineId,
                                  vaccineName: r.vaccineName,
                                  patientName: r.patientName,
                                  documentId: r.documentId,
                                  phone: r.phone,
                                  doseNumber: r.doseNumber,
                                  totalDoses: r.totalDoses,
                                  scheduledDate: r.dueDate,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-xl border border-violet-300 bg-violet-200 px-3 py-1.5 text-[11px] font-extrabold text-violet-950 hover:bg-violet-300/80"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Registrar / Facturar Dosis {r.doseNumber}
                            </button>
                          ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : viewMode === "fecha" ? (
        /* VISTA REGISTRO POR FECHA (INCLUYE TANTO FACTURADAS COMO PRÓXIMOS A VACUNARSE EN SU FECHA) */
        groupedByDateCombined.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-violet-200 bg-white px-6 py-12 text-center">
            <p className="text-sm font-bold text-slate-600">
              No hay registros ni pacientes próximos a vacunarse con este filtro.
            </p>
            <button
              type="button"
              onClick={() => openNewModal()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-violet-300 bg-violet-200 px-4 py-2 text-xs font-extrabold text-violet-950 hover:bg-violet-300/80"
            >
              <Plus className="h-4 w-4" />
              Registrar primera vacuna
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByDateCombined.map(([dateStr, bucket]) => {
              const groupTotal = bucket.recorded
                .filter((i) => i.status !== "cancelada")
                .reduce((s, i) => s + i.amount, 0);
              const totalCount = bucket.recorded.length + bucket.pendingNext.length;
              return (
                <div
                  key={dateStr}
                  className="overflow-hidden rounded-3xl border border-violet-100 bg-white shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-violet-100 bg-gradient-to-r from-violet-50 via-pink-50/40 to-emerald-50/40 px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-violet-700" />
                      <span className="text-sm font-black capitalize text-slate-800">
                        {formatYmdFriendly(dateStr)}
                      </span>
                      {dateStr === todayYmd && (
                        <span className="rounded-full bg-emerald-200 px-2 py-0.5 text-[10px] font-black text-emerald-950">
                          HOY
                        </span>
                      )}
                      <span className="text-xs font-semibold text-slate-500">
                        · {totalCount} registro(s)
                        {bucket.pendingNext.length > 0
                          ? ` (${bucket.pendingNext.length} próximo(s) a vacunarse)`
                          : ""}
                      </span>
                    </div>
                    <span className="tabular-clock rounded-xl bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-900">
                      Facturado día: {formatMoney(groupTotal)}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[860px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-extrabold uppercase text-slate-500">
                          <th className="px-4 py-2.5">Atención</th>
                          <th className="px-4 py-2.5">Paciente</th>
                          <th className="px-4 py-2.5">Vacuna / Dosis</th>
                          <th className="px-4 py-2.5">Próx. Dosis</th>
                          <th className="px-4 py-2.5">N° Comp.</th>
                          <th className="px-4 py-2.5 text-right">Valor</th>
                          <th className="px-4 py-2.5">Usuario</th>
                          <th className="px-4 py-2.5 text-center">Estado / Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bucket.recorded.map((a) => (
                          <tr
                            key={a.id}
                            className={`transition hover:bg-violet-50/30 ${
                              a.status === "cancelada" ? "bg-rose-50/30 opacity-60" : ""
                            }`}
                          >
                            <td className="whitespace-nowrap px-4 py-3 font-mono font-bold text-slate-700">
                              {a.scheduledDate}
                              <p className="text-[10px] text-slate-400">{a.scheduledTime}</p>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-extrabold text-slate-800">{a.patientName}</p>
                              <p className="text-[11px] text-slate-500">
                                {a.documentId ? `CI: ${a.documentId}` : "Sin cédula"}
                                {a.phone ? ` · Tel: ${a.phone}` : ""}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-extrabold text-violet-900">
                                  <Syringe className="h-3 w-3" />
                                  {a.vaccineName}
                                </span>
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-900">
                                  Dosis {a.doseNumber}/{a.totalDoses}
                                </span>
                              </div>
                              {a.lotNumber && (
                                <p className="mt-0.5 text-[10px] text-slate-400">Lote: {a.lotNumber}</p>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-semibold text-sky-800">
                              {a.nextDoseDate || "Esquema completo"}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-mono font-bold text-slate-800">
                              {a.receiptNumber}
                            </td>
                            <td className="tabular-clock whitespace-nowrap px-4 py-3 text-right text-sm font-black text-slate-800">
                              {formatMoney(a.amount)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-bold uppercase text-slate-700">
                              {a.recordedByName}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-center">
                              <div className="inline-flex flex-wrap items-center justify-center gap-1">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${statusPill(a.status)}`}
                                >
                                  {a.status}
                                </span>
                                {canManageVaccines && a.status === "agendada" && (
                                  <button
                                    type="button"
                                    onClick={() => onUpdateStatus(a.id, "aplicada")}
                                    className="inline-flex items-center gap-0.5 rounded-lg border border-emerald-300 bg-emerald-100 px-2 py-1 text-[10px] font-extrabold text-emerald-900 hover:bg-emerald-200"
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    Aplicada
                                  </button>
                                )}
                                {canManageVaccines && a.status !== "cancelada" && a.doseNumber < a.totalDoses && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openNewModal({
                                        vaccineId: a.vaccineId,
                                        vaccineName: a.vaccineName,
                                        patientName: a.patientName,
                                        documentId: a.documentId,
                                        phone: a.phone,
                                        doseNumber: a.doseNumber + 1,
                                        totalDoses: a.totalDoses,
                                        scheduledDate: a.nextDoseDate || todayYmd,
                                      })
                                    }
                                    className="rounded-lg border border-sky-300 bg-sky-100 px-2 py-1 text-[10px] font-extrabold text-sky-900 hover:bg-sky-200"
                                  >
                                    + Dosis {a.doseNumber + 1}
                                  </button>
                                )}
                                {canManageVaccines && a.status !== "cancelada" && (
                                  <button
                                    type="button"
                                    onClick={() => onUpdateStatus(a.id, "cancelada")}
                                    title="Anular"
                                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                  >
                                    <Ban className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}

                        {/* Filas automáticas de PACIENTES PRÓXIMOS A VACUNARSE en esta fecha */}
                        {bucket.pendingNext.map((r) => {
                          const badge = dueBadge(r.daysUntilDue);
                          return (
                            <tr key={r.id} className="bg-amber-50/55 transition hover:bg-amber-50">
                              <td className="whitespace-nowrap px-4 py-3 font-mono font-bold text-amber-900">
                                {r.dueDate}
                                <p className="text-[10px] font-extrabold text-amber-700">PRÓXIMA DOSIS</p>
                              </td>
                              <td className="px-4 py-3">
                                <p className="font-extrabold text-slate-800">{r.patientName}</p>
                                <p className="text-[11px] text-slate-500">
                                  {r.documentId ? `CI: ${r.documentId}` : "Sin cédula"}
                                  {r.phone ? ` · Tel: ${r.phone}` : ""}
                                </p>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-extrabold text-violet-900">
                                    <Syringe className="h-3 w-3" />
                                    {r.vaccineName}
                                  </span>
                                  <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-black text-amber-950">
                                    Dosis {r.doseNumber}/{r.totalDoses}
                                  </span>
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${badge.cls}`}
                                >
                                  {badge.text}
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-[11px] font-bold text-amber-800">
                                Pendiente factura
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right text-xs text-slate-400">
                                —
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-400">
                                —
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    openNewModal({
                                      vaccineId: r.vaccineId,
                                      vaccineName: r.vaccineName,
                                      patientName: r.patientName,
                                      documentId: r.documentId,
                                      phone: r.phone,
                                      doseNumber: r.doseNumber,
                                      totalDoses: r.totalDoses,
                                      scheduledDate: r.dueDate,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-violet-300 bg-violet-200 px-2.5 py-1 text-[10px] font-extrabold text-violet-950 hover:bg-violet-300/80"
                                >
                                  <Plus className="h-3 w-3" />
                                  Registrar Dosis {r.doseNumber}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* VISTA POR PACIENTE */
        groupedByPatient.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-violet-200 bg-white px-6 py-12 text-center">
            <p className="text-sm font-bold text-slate-600">
              No hay pacientes registrados con vacunas todavía.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByPatient.map(([patientKey, items]) => {
              const groupTotal = items
                .filter((i) => i.status !== "cancelada")
                .reduce((s, i) => s + i.amount, 0);
              return (
                <div
                  key={patientKey}
                  className="overflow-hidden rounded-3xl border border-violet-100 bg-white shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-violet-100 bg-gradient-to-r from-violet-50 via-pink-50/40 to-emerald-50/40 px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-violet-700" />
                      <span className="text-sm font-black text-slate-800">
                        {items[0]?.patientName}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">
                        · {items.length} dosis registradas
                      </span>
                    </div>
                    <span className="tabular-clock rounded-xl bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-900">
                      Total: {formatMoney(groupTotal)}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[780px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-extrabold uppercase text-slate-500">
                          <th className="px-4 py-2">Fecha</th>
                          <th className="px-4 py-2">Vacuna / Dosis</th>
                          <th className="px-4 py-2">Próx. Dosis</th>
                          <th className="px-4 py-2">N° Comp.</th>
                          <th className="px-4 py-2 text-right">Valor</th>
                          <th className="px-4 py-2">Usuario</th>
                          <th className="px-4 py-2 text-center">Estado / Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {items.map((a) => (
                          <tr key={a.id} className={a.status === "cancelada" ? "opacity-60" : ""}>
                            <td className="whitespace-nowrap px-4 py-2.5 font-mono font-bold text-slate-700">
                              {a.scheduledDate} {a.scheduledTime}
                            </td>
                            <td className="px-4 py-2.5">
                              <span className="font-extrabold text-violet-900">{a.vaccineName}</span>{" "}
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-900">
                                Dosis {a.doseNumber}/{a.totalDoses}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 font-semibold text-sky-800">
                              {a.nextDoseDate || "Completo"}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 font-mono font-bold text-slate-800">
                              {a.receiptNumber}
                            </td>
                            <td className="tabular-clock whitespace-nowrap px-4 py-2.5 text-right font-black text-slate-800">
                              {formatMoney(a.amount)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 font-bold uppercase text-slate-700">
                              {a.recordedByName}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-center">
                              <div className="inline-flex items-center gap-1">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${statusPill(a.status)}`}
                                >
                                  {a.status}
                                </span>
                                {a.status !== "cancelada" && a.doseNumber < a.totalDoses && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openNewModal({
                                        vaccineId: a.vaccineId,
                                        vaccineName: a.vaccineName,
                                        patientName: a.patientName,
                                        documentId: a.documentId,
                                        phone: a.phone,
                                        doseNumber: a.doseNumber + 1,
                                        totalDoses: a.totalDoses,
                                        scheduledDate: a.nextDoseDate || todayYmd,
                                      })
                                    }
                                    className="rounded-lg border border-sky-300 bg-sky-100 px-2 py-1 text-[10px] font-extrabold text-sky-900 hover:bg-sky-200"
                                  >
                                    + Dosis {a.doseNumber + 1}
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
      )}

      {/* MODAL: ASIGNAR VACUNA CON TIEMPO ENTRE DOSIS */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 p-0 backdrop-blur-xs sm:items-center sm:p-5">
          <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-brand-white shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b-2 border-brand-gold bg-brand-burgundy px-6 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <Syringe className="h-5 w-5 text-brand-gold" />
                <div>
                  <h3 className="font-heading text-base font-bold">Asignar Vacuna, Tiempo entre Dosis y Comprobante</h3>
                  <p className="text-xs text-white/80">
                    La fecha de próxima dosis alimenta automáticamente la lista de próximos a vacunarse
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl p-2 text-white/80 hover:bg-white/15"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAssignmentSubmit} className="flex-1 space-y-4 overflow-y-auto p-6">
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
              </div>

              {/* 2. Vacuna, dosis, tiempo entre dosis y fechas */}
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-violet-100 bg-violet-50/40 p-4 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  <label className="mb-1 block text-xs font-bold text-slate-600">Vacuna *</label>
                  <select
                    value={formVaccineId}
                    onChange={(e) => handleSelectVaccine(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
                  >
                    {activeCatalog.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.defaultDoses} dosis · ${v.defaultPrice})
                      </option>
                    ))}
                    <option value="__other__">+ Otra vacuna...</option>
                  </select>
                </div>

                {formVaccineId === "__other__" && (
                  <div className="sm:col-span-6">
                    <label className="mb-1 block text-xs font-bold text-slate-600">
                      Nombre de la vacuna *
                    </label>
                    <input
                      type="text"
                      required
                      value={formCustomVaccine}
                      onChange={(e) => setFormCustomVaccine(e.target.value)}
                      placeholder="Ej. Varicela / Hepatitis A"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                    />
                  </div>
                )}

                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-bold text-slate-600">Dosis N°</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={formDoseNum}
                    onChange={(e) => {
                      setFormDoseNum(e.target.value);
                      const dNum = Math.max(1, Number(e.target.value) || 1);
                      const cat = activeCatalog.find((c) => c.id === formVaccineId);
                      const days = getIntervalForDose(cat, dNum);
                      setFormIntervalUnit("days");
                      setFormIntervalValue(String(days));
                      setFormNextDate(
                        applyIntervalToNextDate(formDate, dNum, Number(formTotalDoses) || 1, days)
                      );
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-bold text-slate-600">Total Dosis</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={formTotalDoses}
                    onChange={(e) => {
                      setFormTotalDoses(e.target.value);
                      const days = intervalToDays(Number(formIntervalValue) || 0, formIntervalUnit);
                      setFormNextDate(
                        applyIntervalToNextDate(
                          formDate,
                          Number(formDoseNum) || 1,
                          Number(e.target.value) || 1,
                          days
                        )
                      );
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    Fecha de atención *
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => {
                      setFormDate(e.target.value);
                      const days = intervalToDays(Number(formIntervalValue) || 0, formIntervalUnit);
                      setFormNextDate(
                        applyIntervalToNextDate(
                          e.target.value,
                          Number(formDoseNum) || 1,
                          Number(formTotalDoses) || 1,
                          days
                        )
                      );
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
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

                {/* Selector de Tiempo entre Dosis (días / semanas / meses) */}
                <div className="sm:col-span-4">
                  <label className="mb-1 flex items-center gap-1 text-xs font-bold text-violet-900">
                    <Clock className="h-3.5 w-3.5 text-violet-600" />
                    Tiempo hasta próxima dosis
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={3650}
                      value={formIntervalValue}
                      onChange={(e) => {
                        setFormIntervalValue(e.target.value);
                        const days = intervalToDays(Number(e.target.value) || 0, formIntervalUnit);
                        setFormNextDate(
                          applyIntervalToNextDate(
                            formDate,
                            Number(formDoseNum) || 1,
                            Number(formTotalDoses) || 1,
                            days
                          )
                        );
                      }}
                      className="w-20 rounded-xl border border-violet-300 bg-white px-2.5 py-2 text-sm font-black text-violet-950"
                    />
                    <select
                      value={formIntervalUnit}
                      onChange={(e) => {
                        const nextUnit = e.target.value as IntervalUnit;
                        setFormIntervalUnit(nextUnit);
                        const days = intervalToDays(Number(formIntervalValue) || 0, nextUnit);
                        setFormNextDate(
                          applyIntervalToNextDate(
                            formDate,
                            Number(formDoseNum) || 1,
                            Number(formTotalDoses) || 1,
                            days
                          )
                        );
                      }}
                      className="flex-1 rounded-xl border border-violet-300 bg-white px-2 py-2 text-xs font-bold text-violet-950"
                    >
                      <option value="days">Días</option>
                      <option value="weeks">Semanas</option>
                      <option value="months">Meses (30d)</option>
                    </select>
                  </div>
                </div>

                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    Fecha próxima dosis
                  </label>
                  <input
                    type="date"
                    value={formNextDate}
                    onChange={(e) => setFormNextDate(e.target.value)}
                    className="w-full rounded-xl border border-amber-300 bg-amber-50/50 px-2.5 py-2 text-xs font-extrabold text-amber-950"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="mb-1 block text-xs font-bold text-slate-600">Estado inicial</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as VaccineStatus)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-bold"
                  >
                    <option value="agendada">Agendada (Próximo a vacunarse)</option>
                    <option value="aplicada">Ya aplicada</option>
                  </select>
                </div>
                <div className="flex items-end sm:col-span-8">
                  <p className="rounded-xl bg-white/80 px-3 py-2 text-[11px] font-semibold text-violet-800 ring-1 ring-violet-100">
                    {formNextDate
                      ? `El paciente constará automáticamente en "Próximos a Vacunarse" el ${formatYmdFriendly(formNextDate)} para su Dosis ${(Number(formDoseNum) || 1) + 1}/${formTotalDoses}.`
                      : "Esquema de dosis única o última dosis del esquema."}
                  </p>
                </div>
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
                    placeholder="Ej. 113250"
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
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-xs font-bold text-slate-600">Lote (opcional)</label>
                  <input
                    type="text"
                    value={formLot}
                    onChange={(e) => setFormLot(e.target.value)}
                    placeholder="Ej. LT-2026A"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-8">
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    Observaciones (opcional)
                  </label>
                  <input
                    type="text"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Brazo izquierdo / alergias / notas..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-brand-burgundy py-3.5 font-heading text-sm font-bold uppercase text-white shadow-xs transition hover:bg-brand-burgundy-dark"
              >
                Guardar Asignación de Vacuna y Comprobante
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CONFIGURAR CATÁLOGO DE VACUNAS Y TIEMPOS ENTRE CADA DOSIS */}
      {configOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-violet-100 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b-2 border-brand-gold bg-brand-navy px-6 py-4 text-white">
              <div>
                <h3 className="font-heading text-base font-bold text-white">
                  Configurar Vacunas y Tiempos entre Dosis
                </h3>
                <p className="text-xs text-white/80">
                  Define el número de dosis, los días exactos entre cada dosis (ej. Dosis 1→2: 30 días, Dosis 2→3: 150 días) y el valor sugerido.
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
              {/* Nueva vacuna con intervalos por dosis */}
              <form
                onSubmit={handleAddCatalogSubmit}
                className="space-y-3 rounded-2xl border border-violet-200 bg-violet-50/60 p-4"
              >
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-violet-950">
                  Nueva Vacuna
                </h4>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <div className="sm:col-span-6">
                    <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                      Nombre vacuna *
                    </label>
                    <input
                      type="text"
                      required
                      value={newVacName}
                      onChange={(e) => setNewVacName(e.target.value)}
                      placeholder="Ej. Hepatitis A / Dengue / Rabia"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                      Total Dosis
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={newVacDoses}
                      onChange={(e) => {
                        setNewVacDoses(e.target.value);
                        setNewVacIntervals((prev) =>
                          syncIntervalArray(Math.max(1, Number(e.target.value) || 1), prev, "30")
                        );
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                      Valor ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newVacPrice}
                      onChange={(e) => setNewVacPrice(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
                    />
                  </div>
                  <div className="flex items-end sm:col-span-2">
                    <button
                      type="submit"
                      className="inline-flex h-9 w-full items-center justify-center gap-1 rounded-xl border border-violet-300 bg-violet-200 px-3 text-xs font-extrabold text-violet-950 hover:bg-violet-300/80"
                    >
                      <Plus className="h-4 w-4" />
                      Crear
                    </button>
                  </div>
                </div>

                {syncIntervalArray(Math.max(1, Number(newVacDoses) || 1), newVacIntervals, "30").length >
                  0 && (
                  <div className="grid grid-cols-2 gap-2 border-t border-violet-200/70 pt-2.5 sm:grid-cols-4">
                    {syncIntervalArray(
                      Math.max(1, Number(newVacDoses) || 1),
                      newVacIntervals,
                      "30"
                    ).map((val, idx) => (
                      <div key={idx}>
                        <label className="mb-1 block text-[10px] font-bold text-violet-900">
                          Dosis {idx + 1} → {idx + 2} (días)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={val}
                          onChange={(e) => {
                            const copy = syncIntervalArray(
                              Math.max(1, Number(newVacDoses) || 1),
                              newVacIntervals,
                              "30"
                            );
                            copy[idx] = e.target.value;
                            setNewVacIntervals(copy);
                          }}
                          className="w-full rounded-lg border border-violet-300 bg-white px-2.5 py-1.5 text-xs font-extrabold"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </form>

              {/* Listado con edición de tiempos entre dosis */}
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                {catalog.map((v) => {
                  const isEditing = editingVacId === v.id;
                  return (
                    <div key={v.id} className="p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-extrabold text-slate-800">{v.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {v.defaultDoses} dosis · Valor: {formatMoney(v.defaultPrice)}
                            {v.defaultDoses > 1 && (
                              <span>
                                {" "}
                                · Tiempos:{" "}
                                {Array.from({ length: v.defaultDoses - 1 }, (_, i) => {
                                  const d = v.doseIntervalsDays[i] ?? v.doseIntervalDays;
                                  return `D${i + 1}→D${i + 2}: ${formatIntervalLabel(d)}`;
                                }).join(" | ")}
                              </span>
                            )}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => (isEditing ? setEditingVacId(null) : startEditCatalog(v))}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-bold text-sky-900 hover:bg-sky-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            {isEditing ? "Cerrar" : "Editar tiempos"}
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveCatalogItem(v.id)}
                            className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100"
                            title="Eliminar vacuna"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="mt-3 space-y-2.5 rounded-xl border border-sky-200 bg-sky-50/50 p-3">
                          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                            <div>
                              <label className="mb-1 block text-[10px] font-bold uppercase text-slate-600">
                                Total Dosis
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={10}
                                value={editVacDoses}
                                onChange={(e) => {
                                  setEditVacDoses(e.target.value);
                                  setEditVacIntervals((prev) =>
                                    syncIntervalArray(
                                      Math.max(1, Number(e.target.value) || 1),
                                      prev,
                                      "30"
                                    )
                                  );
                                }}
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[10px] font-bold uppercase text-slate-600">
                                Valor ($)
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={editVacPrice}
                                onChange={(e) => setEditVacPrice(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
                              />
                            </div>
                            {syncIntervalArray(
                              Math.max(1, Number(editVacDoses) || 1),
                              editVacIntervals,
                              "30"
                            ).map((val, idx) => (
                              <div key={idx}>
                                <label className="mb-1 block text-[10px] font-bold text-sky-900">
                                  Dosis {idx + 1} → {idx + 2} (días)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={val}
                                  onChange={(e) => {
                                    const copy = syncIntervalArray(
                                      Math.max(1, Number(editVacDoses) || 1),
                                      editVacIntervals,
                                      "30"
                                    );
                                    copy[idx] = e.target.value;
                                    setEditVacIntervals(copy);
                                  }}
                                  className="w-full rounded-lg border border-sky-300 bg-white px-2.5 py-1.5 text-xs font-extrabold"
                                />
                              </div>
                            ))}
                          </div>
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => saveEditCatalog(v.id)}
                              className="rounded-lg border border-emerald-300 bg-emerald-200 px-3.5 py-1.5 text-xs font-extrabold text-emerald-950 hover:bg-emerald-300/80"
                            >
                              Guardar tiempos de {v.name}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
