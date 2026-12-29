"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Clock,
  Minus,
  Pill,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Scan,
  Search,
  Settings2,
  Sparkles,
  Stethoscope,
  Trash2,
  X,
} from "lucide-react";
import type {
  Admission,
  Bed,
  Doctor,
  ImagingType,
  NewVoucherInput,
  Operator,
  PaymentOrder,
  Room,
  VoucherKind,
  VoucherLineItem,
} from "@/types/hospital";
import type { PaymentSlipA5Data } from "@/components/PaymentSlipA5Modal";
import {
  addStayHours,
  formatDateTimeShort,
  formatMoney,
  getCurrentShift,
  getRemainingTime,
} from "@/lib/time";
import { OperatorSelect } from "@/components/OperatorSelect";

interface VoucherModalProps {
  isOpen: boolean;
  admissions: Admission[];
  beds: Bed[];
  rooms?: Room[];
  doctors: Doctor[];
  imagingTypes: ImagingType[];
  operators: Operator[];
  preselectedAdmissionId?: string;
  prefillOrder?: PaymentOrder | null;
  initialKind?: VoucherKind;
  initialHours?: number;
  nextReceiptSuggestion: string;
  defaultUser: string;
  default24hRate: number;
  defaultVisitFee: number;
  nowMs: number;
  canManageImagingCatalog?: boolean;
  onClose: () => void;
  onSubmit: (input: NewVoucherInput) => void;
  onOpenPrintA5?: (data: PaymentSlipA5Data) => void;
  onOpenAdminCatalog: () => void;
}

const PROCEDURE_PRESETS = [
  { label: "Solución Salina IV", amount: 12 },
  { label: "Nebulización + Insumos", amount: 15 },
  { label: "Oxígeno medicinal (6h)", amount: 18 },
  { label: "Analgésico / Antibiótico IV", amount: 22 },
  { label: "Laboratorio / Biometría", amount: 25 },
  { label: "Electrocardiograma (EKG)", amount: 30 },
];

const VISIT_PRESETS = [
  { label: "Honorario Médico de Ingreso", fee: 30 },
  { label: "Honorario Médico Tratante", fee: 50 },
  { label: "Visita Médica Diaria", fee: 30 },
  { label: "Interconsulta Especialista", fee: 50 },
];

const MODALITY_ORDER = [
  "ECOGRAFIA",
  "RAYOS X",
  "TAC",
  "IRM / RMN",
  "DENSITOMETRIA",
  "CONTRASTE / OTROS",
  "OTROS",
];

function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function modalityBadgeClass(modality: string): string {
  switch (modality.toUpperCase()) {
    case "ECOGRAFIA":
      return "border-teal-200 bg-teal-50 text-teal-800";
    case "RAYOS X":
      return "border-sky-200 bg-sky-50 text-sky-800";
    case "TAC":
      return "border-indigo-200 bg-indigo-50 text-indigo-800";
    case "IRM / RMN":
      return "border-violet-200 bg-violet-50 text-violet-800";
    case "DENSITOMETRIA":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "CONTRASTE / OTROS":
      return "border-rose-200 bg-rose-50 text-rose-800";
    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

type DurationPreset = "12" | "24" | "48" | "manual";

interface DraftImagingItem {
  id: string;
  imagingTypeId: string | null;
  modality: string;
  name: string;
  quantity: number;
  unitPrice: string;
  originalPrice?: number;
  isCustom?: boolean;
}

export function VoucherModal({
  isOpen,
  admissions,
  beds,
  rooms = [],
  doctors,
  imagingTypes,
  operators,
  preselectedAdmissionId,
  prefillOrder = null,
  initialKind = "stay",
  initialHours = 24,
  nextReceiptSuggestion,
  defaultUser,
  default24hRate,
  defaultVisitFee,
  nowMs,
  canManageImagingCatalog = true,
  onClose,
  onSubmit,
  onOpenPrintA5,
  onOpenAdminCatalog,
}: VoucherModalProps) {
  const activeAdmissions = useMemo(
    () => admissions.filter((a) => a.status === "active"),
    [admissions]
  );

  const bedById = useMemo(() => new Map(beds.map((b) => [b.id, b])), [beds]);
  const activeImagingTypes = useMemo(
    () => imagingTypes.filter((t) => t.isActive),
    [imagingTypes]
  );

  const [admissionId, setAdmissionId] = useState("");
  const [kind, setKind] = useState<VoucherKind>(initialKind);
  const [receiptNumber, setReceiptNumber] = useState(nextReceiptSuggestion);
  const [durationPreset, setDurationPreset] = useState<DurationPreset>("24");
  const [manualHours, setManualHours] = useState("18");
  const [selectedDoctorSelect, setSelectedDoctorSelect] = useState("");
  const [customDoctorName, setCustomDoctorName] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState(String(default24hRate));
  const [recordedByName, setRecordedByName] = useState(defaultUser);

  // Estado multi-concepto para Imagenología
  const [imgModalityFilter, setImgModalityFilter] = useState<string>("ALL");
  const [imgSearch, setImgSearch] = useState("");
  const [imagingItems, setImagingItems] = useState<DraftImagingItem[]>([]);
  const [imagingNotes, setImagingNotes] = useState("");
  const [imagingError, setImagingError] = useState<string | null>(null);

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const orderAdmId = prefillOrder?.admissionId ?? undefined;
    const chosenId =
      orderAdmId && activeAdmissions.some((a) => a.id === orderAdmId)
        ? orderAdmId
        : preselectedAdmissionId && activeAdmissions.some((a) => a.id === preselectedAdmissionId)
          ? preselectedAdmissionId
          : activeAdmissions[0]?.id ?? "";
    const chosenAdm = activeAdmissions.find((a) => a.id === chosenId);
    const rate24 = chosenAdm?.blockRate ?? default24hRate;

    const effectiveInitKind: VoucherKind =
      prefillOrder &&
      (prefillOrder.category === "stay" ||
        prefillOrder.category === "consumption" ||
        prefillOrder.category === "visit" ||
        prefillOrder.category === "imaging" ||
        prefillOrder.category === "mixed")
        ? prefillOrder.category
        : initialKind;

    const effectiveInitHours =
      prefillOrder && prefillOrder.hoursRequested > 0
        ? prefillOrder.hoursRequested
        : initialHours;

    const preset: DurationPreset =
      effectiveInitHours === 12
        ? "12"
        : effectiveInitHours === 48
          ? "48"
          : effectiveInitHours === 24
            ? "24"
            : "manual";

    const targetDocName = prefillOrder?.doctorName || chosenAdm?.attendingDoctor || "";
    const matchingDoc = doctors.find(
      (d) => d.fullName.toLowerCase() === targetDocName.toLowerCase()
    );
    const defaultDocName = matchingDoc?.fullName ?? doctors[0]?.fullName ?? "__other__";

    setAdmissionId(chosenId);
    setKind(effectiveInitKind);
    setReceiptNumber(nextReceiptSuggestion);
    setDurationPreset(preset);
    if (preset === "manual") setManualHours(String(effectiveInitHours));
    setSelectedDoctorSelect(defaultDocName);
    setCustomDoctorName(defaultDocName === "__other__" ? targetDocName : "");
    setRecordedByName(defaultUser || "");
    setImgModalityFilter("ALL");
    setImgSearch("");
    setImagingNotes(prefillOrder?.notes ?? "");
    setImagingError(null);

    if (prefillOrder && effectiveInitKind === "imaging" && prefillOrder.items.length > 0) {
      setImagingItems(
        prefillOrder.items.map((it) => ({
          id: it.id,
          imagingTypeId: it.imagingTypeId ?? null,
          modality: it.modality,
          name: it.name,
          quantity: it.quantity,
          unitPrice: it.unitPrice.toFixed(2),
          originalPrice: it.originalPrice ?? it.unitPrice,
          isCustom: !it.imagingTypeId,
        }))
      );
      setDescription("");
      setAmount(String(prefillOrder.estimatedAmount));
      return;
    }

    setImagingItems([]);

    if (prefillOrder) {
      setDescription(prefillOrder.description);
      setAmount(String(prefillOrder.estimatedAmount));
      return;
    }

    const calcRate = Number(((rate24 / 24) * effectiveInitHours).toFixed(2));
    if (effectiveInitKind === "stay") {
      setDescription(
        effectiveInitHours === 12
          ? "Media estancia hospitalaria (12h)"
          : `Renovación estadía hospitalaria (${effectiveInitHours}h)`
      );
      setAmount(String(calcRate));
    } else if (effectiveInitKind === "visit") {
      setDescription("Honorario Médico Tratante");
      setAmount("50");
    } else if (effectiveInitKind === "imaging") {
      setDescription("");
      setAmount("0");
    } else if (effectiveInitKind === "mixed") {
      setDescription(`Estadía (+${effectiveInitHours}h) + Procedimiento / Ítem`);
      setAmount(String(calcRate + 15));
    } else {
      setDescription("");
      setAmount("");
    }
  }, [
    isOpen,
    preselectedAdmissionId,
    prefillOrder,
    initialKind,
    initialHours,
    nextReceiptSuggestion,
    defaultUser,
    default24hRate,
    defaultVisitFee,
    activeAdmissions,
    doctors,
  ]);

  // Modalidades disponibles con conteo
  const availableModalities = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of activeImagingTypes) {
      const m = (item.modality || "OTROS").toUpperCase();
      counts.set(m, (counts.get(m) ?? 0) + 1);
    }
    const keys = Array.from(counts.keys()).sort((a, b) => {
      const ia = MODALITY_ORDER.indexOf(a);
      const ib = MODALITY_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b, "es");
    });
    return keys.map((mod) => ({ modality: mod, count: counts.get(mod) ?? 0 }));
  }, [activeImagingTypes]);

  // Estudios filtrados del tarifario
  const filteredTariff = useMemo(() => {
    const q = normalizeSearch(imgSearch.trim());
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    return activeImagingTypes
      .filter((it) => {
        if (imgModalityFilter !== "ALL" && (it.modality || "OTROS").toUpperCase() !== imgModalityFilter) {
          return false;
        }
        if (tokens.length > 0) {
          const hay = normalizeSearch(`${it.modality} ${it.subcategory} ${it.name}`);
          return tokens.every((tok) => hay.includes(tok));
        }
        return true;
      })
      .sort((a, b) => {
        const modCmp = (a.modality || "").localeCompare(b.modality || "", "es");
        if (modCmp !== 0) return modCmp;
        const subCmp = (a.subcategory || "").localeCompare(b.subcategory || "", "es");
        if (subCmp !== 0) return subCmp;
        return a.name.localeCompare(b.name, "es");
      });
  }, [activeImagingTypes, imgModalityFilter, imgSearch]);

  const imagingComputedTotal = useMemo(() => {
    return Number(
      imagingItems
        .reduce((sum, item) => {
          const price = Number(item.unitPrice);
          const safePrice = Number.isFinite(price) && price >= 0 ? price : 0;
          return sum + safePrice * Math.max(1, item.quantity);
        }, 0)
        .toFixed(2)
    );
  }, [imagingItems]);

  const addedQtyByTypeId = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of imagingItems) {
      if (it.imagingTypeId) {
        map.set(it.imagingTypeId, (map.get(it.imagingTypeId) ?? 0) + it.quantity);
      }
    }
    return map;
  }, [imagingItems]);

  if (!isOpen) return null;

  const selectedAdmission = activeAdmissions.find((a) => a.id === admissionId);
  const rate24 = selectedAdmission?.blockRate ?? default24hRate;
  const effectiveHours =
    kind === "stay" || kind === "mixed"
      ? durationPreset === "manual"
        ? Math.max(1, Number(manualHours) || 0)
        : Number(durationPreset)
      : 0;

  const resolvedDoctorName =
    kind === "visit"
      ? selectedDoctorSelect === "__other__"
        ? customDoctorName.trim()
        : selectedDoctorSelect
      : "";

  const buildStayDescription = (hrs: number, currentKind: VoucherKind) => {
    const label =
      hrs === 12
        ? "Media estancia (12h)"
        : hrs === 24
          ? "Estancia completa (24h)"
          : hrs === 48
            ? "Estancia 2 días (48h)"
            : `Estancia manual (${hrs}h)`;
    return currentKind === "mixed" ? `${label} + Procedimiento / Ítem` : label;
  };

  const handleKindChange = (nextKind: VoucherKind) => {
    setKind(nextKind);
    setImagingError(null);
    const hrs = durationPreset === "manual" ? Math.max(1, Number(manualHours) || 12) : Number(durationPreset);
    const stayFee = Number(((rate24 / 24) * hrs).toFixed(2));
    if (nextKind === "stay") {
      setDescription(buildStayDescription(hrs, "stay"));
      setAmount(String(stayFee));
    } else if (nextKind === "visit") {
      setDescription("Honorario Médico Tratante");
      setAmount("50");
    } else if (nextKind === "imaging") {
      setDescription("");
      setAmount(String(imagingComputedTotal));
    } else if (nextKind === "mixed") {
      setDescription(buildStayDescription(hrs, "mixed"));
      setAmount(String(Number((stayFee + 15).toFixed(2))));
    } else {
      setDescription("");
      setAmount("");
    }
  };

  const handleDoctorSelectChange = (val: string) => {
    setSelectedDoctorSelect(val);
    if (val !== "__other__") {
      const docObj = doctors.find((d) => d.fullName === val);
      if (docObj) setAmount(String(docObj.defaultVisitFee));
    }
  };

  const handlePresetChange = (preset: DurationPreset) => {
    setDurationPreset(preset);
    const hrs = preset === "manual" ? Math.max(1, Number(manualHours) || 12) : Number(preset);
    const stayFee = Number(((rate24 / 24) * hrs).toFixed(2));
    setDescription(buildStayDescription(hrs, kind));
    setAmount(String(kind === "mixed" ? Number((stayFee + 15).toFixed(2)) : stayFee));
  };

  const handleAddTariffStudy = (study: ImagingType) => {
    setImagingError(null);
    setImagingItems((prev) => {
      const existingIdx = prev.findIndex(
        (it) => it.imagingTypeId === study.id && Number(it.unitPrice) === study.defaultPrice
      );
      if (existingIdx >= 0) {
        return prev.map((it, idx) =>
          idx === existingIdx ? { ...it, quantity: it.quantity + 1 } : it
        );
      }
      return [
        ...prev,
        {
          id: `li-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          imagingTypeId: study.id,
          modality: (study.modality || "OTROS").toUpperCase(),
          name: study.name,
          quantity: 1,
          unitPrice: study.defaultPrice.toFixed(2),
          originalPrice: study.defaultPrice,
          isCustom: false,
        },
      ];
    });
  };

  const handleAddCustomImagingItem = () => {
    setImagingError(null);
    setImagingItems((prev) => [
      ...prev,
      {
        id: `li-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        imagingTypeId: null,
        modality: imgModalityFilter !== "ALL" ? imgModalityFilter : "OTROS",
        name: "",
        quantity: 1,
        unitPrice: "0.00",
        isCustom: true,
      },
    ]);
  };

  const handleUpdateImagingItem = (id: string, patch: Partial<DraftImagingItem>) => {
    setImagingItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const handleRemoveImagingItem = (id: string) => {
    setImagingItems((prev) => prev.filter((it) => it.id !== id));
  };

  const buildCurrentSlipData = (mode: "orden" | "comprobante"): PaymentSlipA5Data | null => {
    if (!selectedAdmission) return null;
    const bed = selectedAdmission.bedId ? bedById.get(selectedAdmission.bedId) : undefined;
    const room = bed ? rooms.find((r) => r.id === bed.roomId) : undefined;
    const roomLabel = room
      ? `${room.name}${bed ? ` (${bed.code})` : ""}`
      : bed
        ? `Cama ${bed.code}`
        : "Hospitalización";

    if (kind === "imaging") {
      const validLines = imagingItems
        .map((it) => {
          const cleanName = it.name.trim();
          const qty = Math.max(1, Math.round(it.quantity || 1));
          const parsedUnit = Number(it.unitPrice);
          const unitPrice =
            Number.isFinite(parsedUnit) && parsedUnit >= 0 ? Number(parsedUnit.toFixed(2)) : 0;
          return {
            concept: `[${(it.modality || "OTROS").toUpperCase()}] ${cleanName}`,
            quantity: qty,
            amount: Number((qty * unitPrice).toFixed(2)),
          };
        })
        .filter((l) => l.concept.replace(/^\[[^\]]+\]\s*/, "").length > 0);
      if (validLines.length === 0) return null;
      const totalImg = Number(validLines.reduce((s, l) => s + l.amount, 0).toFixed(2));
      return {
        mode,
        documentNumber:
          mode === "comprobante"
            ? receiptNumber.trim() || nextReceiptSuggestion
            : prefillOrder?.orderNumber || `ORD-${nextReceiptSuggestion}`,
        patientName: selectedAdmission.patientName,
        billingClientName: selectedAdmission.billingClientName || selectedAdmission.patientName,
        documentId: selectedAdmission.documentId,
        medicalRecordNumber: selectedAdmission.medicalRecordNumber,
        roomLabel,
        doctorName: selectedAdmission.attendingDoctor,
        lines: validLines,
        totalAmount: totalImg,
        receiptNumber: mode === "comprobante" ? receiptNumber.trim() || nextReceiptSuggestion : undefined,
        recordedByName: (recordedByName || defaultUser || "CAJA").toUpperCase(),
        issuedAtIso: new Date(nowMs).toISOString(),
        notes: imagingNotes.trim() || undefined,
      };
    }

    const numericAmount = Number(amount);
    const safeAmount = Number.isFinite(numericAmount) && numericAmount >= 0 ? numericAmount : 0;
    const conceptText =
      description.trim() ||
      (kind === "stay"
        ? buildStayDescription(effectiveHours, "stay")
        : kind === "visit"
          ? "Visita Médica"
          : "Procedimiento / Ítem");
    const detailText =
      kind === "visit" && resolvedDoctorName
        ? `Médico: ${resolvedDoctorName}`
        : effectiveHours > 0
          ? `Tiempo acreditado: +${effectiveHours}h`
          : undefined;

    return {
      mode,
      documentNumber:
        mode === "comprobante"
          ? receiptNumber.trim() || nextReceiptSuggestion
          : prefillOrder?.orderNumber || `ORD-${nextReceiptSuggestion}`,
      patientName: selectedAdmission.patientName,
      billingClientName: selectedAdmission.billingClientName || selectedAdmission.patientName,
      documentId: selectedAdmission.documentId,
      medicalRecordNumber: selectedAdmission.medicalRecordNumber,
      roomLabel,
      doctorName: resolvedDoctorName || selectedAdmission.attendingDoctor,
      stayPeriodSummary: effectiveHours > 0 ? `+${effectiveHours} horas de estadía` : undefined,
      lines: [
        {
          concept: conceptText,
          detail: detailText,
          quantity: 1,
          amount: safeAmount,
        },
      ],
      totalAmount: safeAmount,
      receiptNumber: mode === "comprobante" ? receiptNumber.trim() || nextReceiptSuggestion : undefined,
      recordedByName: (recordedByName || defaultUser || "CAJA").toUpperCase(),
      issuedAtIso: new Date(nowMs).toISOString(),
    };
  };

  const executeSubmit = (printAfter: boolean) => {
    if (!admissionId || !recordedByName.trim()) return;

    if (kind === "imaging") {
      const validLines: VoucherLineItem[] = imagingItems
        .map((it) => {
          const cleanName = it.name.trim();
          const qty = Math.max(1, Math.round(it.quantity || 1));
          const parsedUnit = Number(it.unitPrice);
          const unitPrice = Number.isFinite(parsedUnit) && parsedUnit >= 0 ? Number(parsedUnit.toFixed(2)) : 0;
          const subtotal = Number((qty * unitPrice).toFixed(2));
          return {
            id: it.id,
            imagingTypeId: it.imagingTypeId,
            modality: (it.modality || "OTROS").toUpperCase(),
            name: cleanName,
            quantity: qty,
            unitPrice,
            originalPrice: it.originalPrice,
            subtotal,
          };
        })
        .filter((it) => it.name.length > 0);

      if (validLines.length === 0) {
        setImagingError("Agrega al menos un estudio de imagenología (del tarifario o manual).");
        return;
      }

      const totalImg = Number(
        validLines.reduce((sum, item) => sum + item.subtotal, 0).toFixed(2)
      );

      const summaryParts = validLines.map((it) => {
        const qtyPrefix = it.quantity > 1 ? `${it.quantity}× ` : "";
        return validLines.length > 1
          ? `${qtyPrefix}${it.name} (${formatMoney(it.subtotal)})`
          : `${qtyPrefix}${it.name}`;
      });
      const autoDesc =
        summaryParts.join(" + ") + (imagingNotes.trim() ? ` · ${imagingNotes.trim()}` : "");

      const slip = printAfter ? buildCurrentSlipData("comprobante") : null;
      onSubmit({
        receiptNumber,
        admissionId,
        kind: "imaging",
        description: autoDesc,
        items: validLines,
        amount: totalImg,
        hoursToAdd: 0,
        recordedByName: recordedByName.trim().toUpperCase(),
        shift: getCurrentShift(),
        paymentOrderId: prefillOrder?.id,
      });
      onClose();
      if (slip && onOpenPrintA5) onOpenPrintA5(slip);
      return;
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount < 0) return;

    const slip = printAfter ? buildCurrentSlipData("comprobante") : null;
    onSubmit({
      receiptNumber,
      admissionId,
      kind,
      description:
        description.trim() ||
        (kind === "stay"
          ? buildStayDescription(effectiveHours, "stay")
          : kind === "visit"
            ? "Visita Médica"
            : "Procedimiento / Ítem"),
      doctorName: kind === "visit" ? resolvedDoctorName : undefined,
      amount: numericAmount,
      hoursToAdd: effectiveHours,
      recordedByName: recordedByName.trim().toUpperCase(),
      shift: getCurrentShift(),
      paymentOrderId: prefillOrder?.id,
    });
    onClose();
    if (slip && onOpenPrintA5) onOpenPrintA5(slip);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSubmit(false);
  };

  const previewPaidUntil =
    selectedAdmission && effectiveHours > 0
      ? addStayHours(selectedAdmission.paidUntil, effectiveHours, nowMs)
      : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 p-0 backdrop-blur-xs sm:items-center sm:p-4 lg:p-6">
      <div
        className={`flex max-h-[95vh] w-full flex-col overflow-hidden rounded-t-3xl border border-sky-100 bg-white shadow-2xl sm:rounded-3xl ${
          kind === "imaging" ? "max-w-5xl" : "max-w-3xl"
        }`}
      >
        <div className="flex items-center justify-between border-b-2 border-brand-gold bg-brand-navy px-6 py-4 text-white lg:px-7">
          <div className="flex items-center gap-3">
            <Receipt className="h-6 w-6 text-brand-gold" />
            <div>
              <h3 className="font-heading text-base font-bold lg:text-lg">Ingreso de Comprobante</h3>
              <p className="text-xs text-white/80">
                Estadía, Procedimiento/Ítem, Visita Médica o Imagenología (multi-estudio)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-white/80 hover:bg-white/15"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6 lg:p-7">
          {activeAdmissions.length === 0 ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center text-sm text-amber-800">
              No hay pacientes hospitalizados activos. Registra primero un Nuevo Paciente.
            </div>
          ) : (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Paciente / Cama
                </label>
                <select
                  value={admissionId}
                  onChange={(e) => {
                    setAdmissionId(e.target.value);
                    const found = activeAdmissions.find((a) => a.id === e.target.value);
                    const docMatch = doctors.find(
                      (d) => d.fullName.toLowerCase() === (found?.attendingDoctor ?? "").toLowerCase()
                    );
                    if (docMatch) {
                      setSelectedDoctorSelect(docMatch.fullName);
                      if (kind === "visit") setAmount(String(docMatch.defaultVisitFee));
                    }
                    if (found && (kind === "stay" || kind === "mixed")) {
                      const hrs =
                        durationPreset === "manual"
                          ? Math.max(1, Number(manualHours) || 12)
                          : Number(durationPreset);
                      const nextStayFee = Number(((found.blockRate / 24) * hrs).toFixed(2));
                      setAmount(
                        String(kind === "mixed" ? Number((nextStayFee + 15).toFixed(2)) : nextStayFee)
                      );
                    }
                  }}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-sky-400 focus:outline-none"
                >
                  {activeAdmissions.map((adm) => {
                    const bed = adm.bedId ? bedById.get(adm.bedId) : undefined;
                    const rem = getRemainingTime(adm.paidUntil, nowMs);
                    return (
                      <option key={adm.id} value={adm.id}>
                        [{bed?.code ?? "Sin cama"}] {adm.patientName} — ({rem.formatted})
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* 5 pestañas de comprobante */}
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Tipo de Comprobante
                </label>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                  {[
                    { id: "stay" as VoucherKind, label: "Estadía", icon: Clock },
                    { id: "consumption" as VoucherKind, label: "Proced./Ítem", icon: Pill },
                    { id: "visit" as VoucherKind, label: "Visita Méd.", icon: Stethoscope },
                    { id: "imaging" as VoucherKind, label: "Imagenología", icon: Scan },
                    { id: "mixed" as VoucherKind, label: "Mixto", icon: Sparkles },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = kind === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleKindChange(opt.id)}
                        className={`flex flex-col items-center justify-center gap-1 rounded-2xl border-2 px-1.5 py-2 text-[10px] font-bold transition ${
                          active
                            ? "border-brand-navy bg-brand-navy text-white shadow-xs"
                            : "border-slate-200 bg-brand-white text-slate-600 hover:border-brand-navy-border hover:bg-brand-navy-soft hover:text-brand-navy"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ==================== PANEL IMAGENOLOGÍA MULTI-CONCEPTO ==================== */}
              {kind === "imaging" && (
                <div className="space-y-3.5 rounded-2xl border border-cyan-200 bg-cyan-50/55 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-cyan-950">
                        <Scan className="h-4 w-4 text-cyan-700" />
                        Tarifario de Imagenología — Varios conceptos en un solo comprobante
                      </h4>
                      <p className="text-[11px] text-cyan-900/75">
                        Combina TAC, IRM/RMN, Rayos X, Ecografía, Densitometría o Contrastes y ajusta el valor si es necesario.
                      </p>
                    </div>
                    {canManageImagingCatalog && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAdminCatalog();
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-cyan-300 bg-white px-2.5 py-1.5 text-[11px] font-extrabold text-cyan-900 hover:bg-cyan-100"
                      >
                        <Settings2 className="h-3.5 w-3.5" />
                        Administrar tarifario ({activeImagingTypes.length})
                      </button>
                    )}
                  </div>

                  {/* Chips de modalidad */}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setImgModalityFilter("ALL")}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-extrabold transition ${
                        imgModalityFilter === "ALL"
                          ? "border-cyan-500 bg-cyan-200 text-cyan-950"
                          : "border-cyan-200 bg-white text-slate-600 hover:bg-cyan-50"
                      }`}
                    >
                      Todas ({activeImagingTypes.length})
                    </button>
                    {availableModalities.map(({ modality, count }) => (
                      <button
                        key={modality}
                        type="button"
                        onClick={() => setImgModalityFilter(modality)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-extrabold transition ${
                          imgModalityFilter === modality
                            ? "border-cyan-500 bg-cyan-200 text-cyan-950"
                            : "border-cyan-200 bg-white text-slate-700 hover:bg-cyan-50"
                        }`}
                      >
                        {modality} ({count})
                      </button>
                    ))}
                  </div>

                  {/* Buscador + botón de concepto libre */}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={imgSearch}
                        onChange={(e) => setImgSearch(e.target.value)}
                        placeholder="Buscar estudio (ej. TAC cerebro, IRM rodilla, torax, doppler, contraste)..."
                        className="w-full rounded-xl border border-cyan-300 bg-white py-2 pr-8 pl-9 text-sm font-medium text-slate-900 focus:border-cyan-500 focus:outline-none"
                      />
                      {imgSearch && (
                        <button
                          type="button"
                          onClick={() => setImgSearch("")}
                          className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                          aria-label="Limpiar búsqueda"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleAddCustomImagingItem}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-100 px-3.5 py-2 text-xs font-extrabold text-indigo-950 hover:bg-indigo-200/80"
                    >
                      <Plus className="h-4 w-4" />
                      Concepto manual
                    </button>
                  </div>

                  {/* Listado rápido del tarifario */}
                  <div className="max-h-56 overflow-y-auto rounded-2xl border border-cyan-200 bg-white">
                    {filteredTariff.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-slate-500">
                        No se encontraron estudios con &ldquo;{imgSearch}&rdquo;. Puedes usar{" "}
                        <strong>Concepto manual</strong> para agregarlo.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {filteredTariff.map((study) => {
                          const qtyAdded = addedQtyByTypeId.get(study.id) ?? 0;
                          return (
                            <div
                              key={study.id}
                              className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition hover:bg-cyan-50/70 ${
                                qtyAdded > 0 ? "bg-emerald-50/50" : ""
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-black ${modalityBadgeClass(
                                      study.modality
                                    )}`}
                                  >
                                    {study.modality}
                                  </span>
                                  <span className="font-bold text-slate-900">{study.name}</span>
                                  {qtyAdded > 0 && (
                                    <span className="rounded-full bg-emerald-200 px-1.5 py-0.5 text-[10px] font-black text-emerald-950">
                                      Agregado ×{qtyAdded}
                                    </span>
                                  )}
                                </div>
                                {study.subcategory && (
                                  <p className="mt-0.5 text-[10px] font-medium text-slate-400">
                                    {study.subcategory}
                                  </p>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <span className="tabular-clock font-extrabold text-slate-800">
                                  {formatMoney(study.defaultPrice)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleAddTariffStudy(study)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-cyan-100 px-2.5 py-1 text-[11px] font-extrabold text-cyan-950 hover:bg-cyan-200"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  Agregar
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Conceptos agregados a este comprobante (editables en cantidad y valor) */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h5 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                        Conceptos en este comprobante ({imagingItems.length})
                      </h5>
                      <span className="tabular-clock rounded-xl bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-900">
                        Total: {formatMoney(imagingComputedTotal)}
                      </span>
                    </div>

                    {imagingItems.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-200 py-5 text-center text-xs text-slate-400">
                        Selecciona uno o varios estudios del tarifario arriba (ej. TAC + IRM + RX) o agrega un concepto manual.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {imagingItems.map((item) => {
                          const unitNum = Number(item.unitPrice);
                          const safeUnit = Number.isFinite(unitNum) && unitNum >= 0 ? unitNum : 0;
                          const subtotal = Number((safeUnit * Math.max(1, item.quantity)).toFixed(2));
                          const isAdjusted =
                            item.originalPrice !== undefined &&
                            Math.abs(safeUnit - item.originalPrice) >= 0.005;

                          return (
                            <div
                              key={item.id}
                              className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 sm:grid-cols-12 sm:items-center"
                            >
                              {/* Modalidad + Nombre */}
                              <div className="space-y-1 sm:col-span-6">
                                {item.isCustom ? (
                                  <div className="flex gap-1.5">
                                    <select
                                      value={item.modality}
                                      onChange={(e) =>
                                        handleUpdateImagingItem(item.id, { modality: e.target.value })
                                      }
                                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-extrabold text-slate-700"
                                    >
                                      {MODALITY_ORDER.map((m) => (
                                        <option key={m} value={m}>
                                          {m}
                                        </option>
                                      ))}
                                    </select>
                                    <input
                                      type="text"
                                      required
                                      value={item.name}
                                      onChange={(e) =>
                                        handleUpdateImagingItem(item.id, { name: e.target.value })
                                      }
                                      placeholder="Nombre del estudio o concepto..."
                                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-900"
                                    />
                                  </div>
                                ) : (
                                  <div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className={`rounded-md border px-1.5 py-0.5 text-[10px] font-black ${modalityBadgeClass(
                                          item.modality
                                        )}`}
                                      >
                                        {item.modality}
                                      </span>
                                      <span className="text-xs font-extrabold text-slate-900">
                                        {item.name}
                                      </span>
                                    </div>
                                    {isAdjusted && item.originalPrice !== undefined && (
                                      <div className="mt-1 flex items-center gap-1.5">
                                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                          Valor ajustado (tarifa: {formatMoney(item.originalPrice)})
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleUpdateImagingItem(item.id, {
                                              unitPrice: item.originalPrice!.toFixed(2),
                                            })
                                          }
                                          className="inline-flex items-center gap-0.5 text-[10px] font-bold text-sky-700 hover:underline"
                                          title="Restaurar precio del tarifario"
                                        >
                                          <RotateCcw className="h-3 w-3" />
                                          Restaurar
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Cantidad */}
                              <div className="flex items-center gap-1 sm:col-span-2 sm:justify-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateImagingItem(item.id, {
                                      quantity: Math.max(1, item.quantity - 1),
                                    })
                                  }
                                  className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                                  aria-label="Restar cantidad"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="w-7 text-center text-xs font-black text-slate-800">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateImagingItem(item.id, {
                                      quantity: item.quantity + 1,
                                    })
                                  }
                                  className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                                  aria-label="Sumar cantidad"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>

                              {/* Valor unitario editable */}
                              <div className="sm:col-span-2">
                                <label className="block text-[10px] font-bold text-slate-400 sm:hidden">
                                  Valor unit. ($)
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={item.unitPrice}
                                  onChange={(e) =>
                                    handleUpdateImagingItem(item.id, { unitPrice: e.target.value })
                                  }
                                  aria-label="Valor unitario editable"
                                  className={`w-full rounded-lg border bg-white px-2 py-1 text-right text-xs font-extrabold ${
                                    isAdjusted
                                      ? "border-amber-400 text-amber-950 ring-1 ring-amber-200"
                                      : "border-slate-300 text-slate-900"
                                  }`}
                                />
                              </div>

                              {/* Subtotal + Eliminar */}
                              <div className="flex items-center justify-between gap-1 sm:col-span-2 sm:justify-end">
                                <span className="tabular-clock text-xs font-black text-emerald-800">
                                  {formatMoney(subtotal)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveImagingItem(item.id)}
                                  className="rounded-lg p-1 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                                  title="Quitar concepto"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {imagingError && (
                      <p className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                        {imagingError}
                      </p>
                    )}
                  </div>

                  {/* # Factura + Total + Observación opcional */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-4">
                      <label className="mb-1 block text-xs font-bold text-slate-600">
                        # Factura / Comprobante *
                      </label>
                      <input
                        type="text"
                        required
                        value={receiptNumber}
                        onChange={(e) => setReceiptNumber(e.target.value)}
                        placeholder="001-0463"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-xs font-bold text-slate-600">
                        Total Comprobante ($)
                      </label>
                      <div className="tabular-clock flex h-[38px] items-center rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-sm font-black text-emerald-900">
                        {formatMoney(imagingComputedTotal)}
                      </div>
                    </div>
                    <div className="sm:col-span-5">
                      <label className="mb-1 block text-xs font-bold text-slate-600">
                        Observación adicional (opcional)
                      </label>
                      <input
                        type="text"
                        value={imagingNotes}
                        onChange={(e) => setImagingNotes(e.target.value)}
                        placeholder="Ej. Descuento convenio / Estudio urgente"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Selector de Doctor desplegable desde la base de datos (para Visita Médica) */}
              {kind === "visit" && (
                <div className="space-y-2.5 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5">
                  <label className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-900">
                    <Stethoscope className="h-4 w-4 text-indigo-600" />
                    Doctor de la Visita Médica (catálogo de base de datos)
                  </label>
                  <select
                    value={selectedDoctorSelect}
                    onChange={(e) => handleDoctorSelectChange(e.target.value)}
                    required
                    className="w-full rounded-xl border border-indigo-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-900"
                  >
                    {doctors.map((doc) => (
                      <option key={doc.id} value={doc.fullName}>
                        {doc.fullName} — {doc.specialty} (${doc.defaultVisitFee})
                      </option>
                    ))}
                    <option value="__other__">+ Registrar otro médico nuevo...</option>
                  </select>

                  {selectedDoctorSelect === "__other__" && (
                    <input
                      type="text"
                      required
                      value={customDoctorName}
                      onChange={(e) => setCustomDoctorName(e.target.value)}
                      placeholder="Nombre completo del médico (se guardará en la BD)"
                      className="w-full rounded-xl border border-indigo-300 bg-white px-3 py-2 text-sm font-semibold"
                    />
                  )}

                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {VISIT_PRESETS.map((vp) => (
                      <button
                        key={vp.label}
                        type="button"
                        onClick={() => {
                          setDescription(vp.label);
                          setAmount(String(vp.fee));
                        }}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                          description === vp.label
                            ? "border-indigo-300 bg-indigo-200 text-indigo-950"
                            : "border-indigo-200 bg-white text-indigo-800 hover:bg-indigo-100"
                        }`}
                      >
                        {vp.label} (${vp.fee})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Selector flexible: 12h (media estancia), 24h, 48h o manual */}
              {(kind === "stay" || kind === "mixed") && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-emerald-900">
                      Tiempo de estadía a sumar
                    </span>
                    <span className="rounded-full border border-emerald-300 bg-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-950">
                      +{effectiveHours}h
                    </span>
                  </div>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      { id: "12" as const, label: "Media (12h)" },
                      { id: "24" as const, label: "1 día (24h)" },
                      { id: "48" as const, label: "2 días (48h)" },
                      { id: "manual" as const, label: "Manual" },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handlePresetChange(opt.id)}
                        className={`rounded-xl border px-2 py-2 text-xs font-extrabold transition ${
                          durationPreset === opt.id
                            ? "border-emerald-400 bg-emerald-200 text-emerald-950"
                            : "border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-100"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {durationPreset === "manual" && (
                    <div className="mt-2.5">
                      <label className="mb-1 block text-[11px] font-bold text-emerald-900">
                        Horas exactas a sumar
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="720"
                        value={manualHours}
                        onChange={(e) => {
                          setManualHours(e.target.value);
                          const hrs = Math.max(1, Number(e.target.value) || 1);
                          setDescription(buildStayDescription(hrs, kind));
                          const stayFee = Number(((rate24 / 24) * hrs).toFixed(2));
                          setAmount(String(kind === "mixed" ? Number((stayFee + 15).toFixed(2)) : stayFee));
                        }}
                        className="w-full rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-sm font-extrabold"
                      />
                    </div>
                  )}

                  {previewPaidUntil && (
                    <p className="mt-2 text-[11px] font-medium text-emerald-800">
                      Nuevo vencimiento:{" "}
                      <strong>{formatDateTimeShort(previewPaidUntil)}</strong> (
                      {getRemainingTime(previewPaidUntil, nowMs).formatted})
                    </p>
                  )}
                </div>
              )}

              {(kind === "consumption" || kind === "mixed") && (
                <div>
                  <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Procedimientos / Ítems frecuentes
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {PROCEDURE_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setDescription(
                            kind === "mixed"
                              ? `Estancia (+${effectiveHours}h) + ${preset.label}`
                              : preset.label
                          );
                          const base =
                            kind === "mixed"
                              ? Number(((rate24 / 24) * effectiveHours).toFixed(2))
                              : 0;
                          setAmount(String(Number((base + preset.amount).toFixed(2))));
                        }}
                        className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800"
                      >
                        {preset.label} (${preset.amount})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Campos estándar para Estadía, Procedimiento, Visita y Mixto */}
              {kind !== "imaging" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-600">
                        # Comprobante
                      </label>
                      <input
                        type="text"
                        required
                        value={receiptNumber}
                        onChange={(e) => setReceiptNumber(e.target.value)}
                        placeholder="001-0463"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-600">
                        Valor ($ USD)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="35.00"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-extrabold text-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600">
                      {kind === "visit"
                        ? "Concepto / Observación de la Visita"
                        : "Descripción (Procedimiento / Ítem)"}
                    </label>
                    <input
                      type="text"
                      required
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={
                        kind === "visit"
                          ? "Ej. Visita Médica Diaria / Control postoperatorio"
                          : "Ej. Media estancia 12h / Nebulización / Laboratorio"
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                    />
                  </div>
                </>
              )}

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <OperatorSelect
                  operators={operators}
                  value={recordedByName}
                  onChange={setRecordedByName}
                  label="Registrado por (Usuario) *"
                />
              </div>

              <div className="space-y-2">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <button
                    type="submit"
                    disabled={kind === "imaging" && imagingItems.length === 0}
                    className="rounded-xl bg-brand-burgundy px-4 py-3.5 font-heading text-xs font-bold text-white shadow-xs transition hover:bg-brand-burgundy-dark active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-7 sm:text-sm"
                  >
                    {kind === "visit"
                      ? "Guardar Visita Médica"
                      : kind === "imaging"
                        ? `Guardar Imagenología (${imagingItems.length} · ${formatMoney(imagingComputedTotal)})`
                        : effectiveHours > 0
                          ? `Guardar y Sumar +${effectiveHours}h`
                          : "Guardar Comprobante"}
                  </button>
                  {onOpenPrintA5 && (
                    <button
                      type="button"
                      disabled={kind === "imaging" && imagingItems.length === 0}
                      onClick={() => executeSubmit(true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-navy px-4 py-3.5 font-heading text-xs font-bold text-white shadow-xs transition hover:bg-brand-navy-dark disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-5 sm:text-sm"
                    >
                      <Printer className="h-4 w-4 text-brand-gold" />
                      Guardar e Imprimir A5
                    </button>
                  )}
                </div>

                {onOpenPrintA5 && (
                  <button
                    type="button"
                    disabled={kind === "imaging" && imagingItems.length === 0}
                    onClick={() => {
                      const slip = buildCurrentSlipData("orden");
                      if (slip) onOpenPrintA5(slip);
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-brand-navy-border bg-brand-navy-soft py-2 text-xs font-bold text-brand-navy transition hover:bg-brand-navy hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Imprimir Orden A5 con datos para pago (sin guardar todavía)
                  </button>
                )}
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
