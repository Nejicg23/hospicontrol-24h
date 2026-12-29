"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  Minus,
  Plus,
  Printer,
  Scan,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type {
  Admission,
  Bed,
  Doctor,
  ImagingType,
  NewPaymentOrderInput,
  Operator,
  PaymentOrder,
  PaymentOrderCategory,
  PaymentOrderPriority,
  PaymentOrderStatus,
  Room,
  VoucherLineItem,
} from "@/types/hospital";
import type { PaymentSlipA5Data } from "@/components/PaymentSlipA5Modal";
import {
  formatDateDDMMYY,
  formatMoney,
  formatTimeOnly,
  getPendingStayAccruals,
} from "@/lib/time";
import { OperatorSelect } from "@/components/OperatorSelect";

interface PaymentOrdersScreenProps {
  orders: PaymentOrder[];
  admissions: Admission[];
  beds: Bed[];
  rooms: Room[];
  doctors: Doctor[];
  imagingTypes: ImagingType[];
  operators: Operator[];
  nowMs: number;
  defaultUser: string;
  nextReceiptSuggestion: string;
  canCreateOrder: boolean;
  canCollectOrder: boolean;
  onCreateOrder: (input: NewPaymentOrderInput) => void;
  onCollectInVoucherModal: (order: PaymentOrder) => void;
  onOpenQuickStayPay: (admissionId: string) => void;
  onPrintPendingStayA5: (admissionId: string) => void;
  onPrintA5: (data: PaymentSlipA5Data) => void;
  onMarkOrderPaidDirect: (
    orderId: string,
    details: { receiptNumber: string; paidByName: string; finalAmount?: number }
  ) => void;
  onCancelOrder: (orderId: string) => void;
}

const CATEGORY_META: Record<PaymentOrderCategory, { label: string; cls: string }> = {
  stay: { label: "Estadía", cls: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  consumption: { label: "Proced./Ítem", cls: "border-brand-navy-border bg-brand-navy-soft text-brand-navy" },
  visit: { label: "Visita Médica", cls: "border-brand-gold-border bg-brand-gold-soft text-brand-gold-dark" },
  imaging: { label: "Imagenología", cls: "border-brand-cyan-border bg-brand-cyan-soft text-brand-navy" },
  holter: { label: "Holter / MAPA", cls: "border-brand-navy-border bg-brand-navy-soft text-brand-navy" },
  vaccine: { label: "Vacuna", cls: "border-brand-burgundy-border bg-brand-burgundy-soft text-brand-burgundy" },
  mixed: { label: "Mixto", cls: "border-brand-burgundy-border bg-brand-burgundy-soft text-brand-burgundy" },
};

function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function PaymentOrdersScreen({
  orders,
  admissions,
  beds,
  rooms,
  doctors,
  imagingTypes,
  operators,
  nowMs,
  defaultUser,
  nextReceiptSuggestion,
  canCreateOrder,
  canCollectOrder,
  onCreateOrder,
  onCollectInVoucherModal,
  onOpenQuickStayPay,
  onPrintPendingStayA5,
  onPrintA5,
  onMarkOrderPaidDirect,
  onCancelOrder,
}: PaymentOrdersScreenProps) {
  const [statusFilter, setStatusFilter] = useState<PaymentOrderStatus | "all">("pendiente");
  const [priorityFilter, setPriorityFilter] = useState<"all" | PaymentOrderPriority>("all");
  const [query, setQuery] = useState("");

  // Modal Nueva Orden a Pagar (Enfermería -> Caja)
  const [createOpen, setCreateOpen] = useState(false);
  const [patientSource, setPatientSource] = useState<"hospitalized" | "external">("hospitalized");
  const [selectedAdmId, setSelectedAdmId] = useState("");
  const [externalPatient, setExternalPatient] = useState("");
  const [category, setCategory] = useState<PaymentOrderCategory>("consumption");
  const [priority, setPriority] = useState<PaymentOrderPriority>("normal");
  const [description, setDescription] = useState("");
  const [estimatedAmount, setEstimatedAmount] = useState("");
  const [hoursRequested, setHoursRequested] = useState("24");
  const [doctorName, setDoctorName] = useState("");
  const [notes, setNotes] = useState("");
  const [requestedBy, setRequestedBy] = useState(defaultUser || "");

  // Selector multi-estudio de Imagenología dentro de la orden
  const [imgSearch, setImgSearch] = useState("");
  const [orderImgItems, setOrderImgItems] = useState<VoucherLineItem[]>([]);

  // Modal de cobro directo para órdenes externas (Holter/Vacuna/sin ingreso hospitalario)
  const [directPayOrder, setDirectPayOrder] = useState<PaymentOrder | null>(null);
  const [payReceipt, setPayReceipt] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payOperator, setPayOperator] = useState(defaultUser || "");

  const activeAdmissions = useMemo(
    () => admissions.filter((a) => a.status === "active"),
    [admissions]
  );
  const bedById = useMemo(() => new Map(beds.map((b) => [b.id, b])), [beds]);
  const roomById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const activeImaging = useMemo(() => imagingTypes.filter((t) => t.isActive), [imagingTypes]);

  const accumulatedStays = useMemo(() => {
    return activeAdmissions
      .map((adm) => {
        const accrual = getPendingStayAccruals(
          { status: adm.status, paidUntil: adm.paidUntil, blockRate: adm.blockRate },
          nowMs
        );
        const bed = adm.bedId ? bedById.get(adm.bedId) : undefined;
        const room = bed ? roomById.get(bed.roomId) : undefined;
        return { adm, accrual, bed, room };
      })
      .filter((x) => x.accrual.pendingCount > 0)
      .sort((a, b) => b.accrual.pendingAmount - a.accrual.pendingAmount);
  }, [activeAdmissions, bedById, roomById, nowMs]);

  const buildOrderSlipA5 = (
    order: PaymentOrder,
    override?: { mode?: "orden" | "comprobante"; receiptNumber?: string; amount?: number; paidByName?: string }
  ): PaymentSlipA5Data => {
    const adm = order.admissionId
      ? admissions.find((a) => a.id === order.admissionId)
      : undefined;
    const bed = adm?.bedId ? bedById.get(adm.bedId) : undefined;
    const room = bed ? roomById.get(bed.roomId) : undefined;
    const roomLabel = room
      ? `${room.name}${bed ? ` (${bed.code})` : ""}`
      : order.bedCode
        ? `Cama ${order.bedCode}`
        : "Ambulatorio";
    const resolvedMode = override?.mode ?? (order.status === "pagada" ? "comprobante" : "orden");
    const resolvedAmount = override?.amount ?? order.estimatedAmount;
    const lines =
      order.items.length > 0
        ? order.items.map((it) => ({
            concept: `[${it.modality}] ${it.name}`,
            quantity: it.quantity,
            amount: it.subtotal,
          }))
        : [
            {
              concept: order.description,
              detail: order.doctorName
                ? `Médico: ${order.doctorName}`
                : order.hoursRequested > 0
                  ? `Tiempo solicitado: +${order.hoursRequested}h`
                  : undefined,
              quantity: 1,
              amount: resolvedAmount,
            },
          ];

    return {
      mode: resolvedMode,
      documentNumber:
        resolvedMode === "comprobante"
          ? override?.receiptNumber || order.receiptNumber || order.orderNumber
          : order.orderNumber,
      patientName: order.patientName,
      billingClientName: adm?.billingClientName || order.patientName,
      documentId: adm?.documentId,
      medicalRecordNumber: adm?.medicalRecordNumber,
      roomLabel,
      doctorName: order.doctorName || adm?.attendingDoctor,
      lines,
      totalAmount: resolvedAmount,
      receiptNumber:
        resolvedMode === "comprobante"
          ? override?.receiptNumber || order.receiptNumber || order.orderNumber
          : undefined,
      recordedByName:
        resolvedMode === "comprobante"
          ? override?.paidByName || order.paidByName || defaultUser || "CAJA"
          : order.requestedByName,
      issuedAtIso: order.paidAt || order.createdAt,
      notes: order.notes || undefined,
    };
  };

  const filteredImaging = useMemo(() => {
    const q = normalizeSearch(imgSearch.trim());
    if (!q) return activeImaging.slice(0, 40);
    const tokens = q.split(/\s+/).filter(Boolean);
    return activeImaging
      .filter((it) => {
        const hay = normalizeSearch(`${it.modality} ${it.subcategory} ${it.name}`);
        return tokens.every((tok) => hay.includes(tok));
      })
      .slice(0, 40);
  }, [activeImaging, imgSearch]);

  const openCreateModal = () => {
    const firstAdm = activeAdmissions[0];
    setPatientSource(firstAdm ? "hospitalized" : "external");
    setSelectedAdmId(firstAdm?.id ?? "");
    setExternalPatient("");
    setCategory("consumption");
    setPriority("normal");
    setDescription("");
    setEstimatedAmount("");
    setHoursRequested("24");
    setDoctorName(doctors[0]?.fullName ?? "");
    setNotes("");
    setRequestedBy(defaultUser || "");
    setImgSearch("");
    setOrderImgItems([]);
    setCreateOpen(true);
  };

  const handleAddOrderImg = (study: ImagingType) => {
    setOrderImgItems((prev) => {
      const idx = prev.findIndex((x) => x.imagingTypeId === study.id);
      if (idx >= 0) {
        return prev.map((it, i) =>
          i === idx
            ? {
                ...it,
                quantity: it.quantity + 1,
                subtotal: Number(((it.quantity + 1) * it.unitPrice).toFixed(2)),
              }
            : it
        );
      }
      return [
        ...prev,
        {
          id: `oli-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          imagingTypeId: study.id,
          modality: (study.modality || "OTROS").toUpperCase(),
          name: study.name,
          quantity: 1,
          unitPrice: study.defaultPrice,
          originalPrice: study.defaultPrice,
          subtotal: study.defaultPrice,
        },
      ];
    });
  };

  const imgItemsTotal = useMemo(
    () => Number(orderImgItems.reduce((s, it) => s + it.subtotal, 0).toFixed(2)),
    [orderImgItems]
  );

  const filteredOrders = useMemo(() => {
    const q = normalizeSearch(query.trim());
    return orders
      .filter((o) => {
        if (statusFilter !== "all" && o.status !== statusFilter) return false;
        if (priorityFilter !== "all" && o.priority !== priorityFilter) return false;
        if (q) {
          const hay = normalizeSearch(
            `${o.orderNumber} ${o.patientName} ${o.description} ${o.requestedByName} ${o.receiptNumber}`
          );
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status === "pendiente" && b.status === "pendiente") {
          if (a.priority !== b.priority) return a.priority === "urgente" ? -1 : 1;
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [orders, statusFilter, priorityFilter, query]);

  const summary = useMemo(() => {
    const pending = orders.filter((o) => o.status === "pendiente");
    const urgent = pending.filter((o) => o.priority === "urgente").length;
    const pendingTotal = pending.reduce((s, o) => s + o.estimatedAmount, 0);
    const paid = orders.filter((o) => o.status === "pagada");
    return {
      pendingCount: pending.length,
      urgentCount: urgent,
      pendingTotal,
      paidCount: paid.length,
    };
  }, [orders]);

  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const adm =
      patientSource === "hospitalized"
        ? activeAdmissions.find((a) => a.id === selectedAdmId) ?? null
        : null;
    const resolvedPatient = adm ? adm.patientName : externalPatient.trim();
    if (!resolvedPatient || !requestedBy.trim()) return;

    const bed = adm?.bedId ? bedById.get(adm.bedId) : undefined;

    let finalDesc = description.trim();
    let finalAmount = Number(estimatedAmount) || 0;
    let finalItems: VoucherLineItem[] = [];

    if (category === "imaging" && orderImgItems.length > 0) {
      finalItems = orderImgItems;
      finalAmount = imgItemsTotal;
      const summaryParts = orderImgItems.map((it) =>
        orderImgItems.length > 1
          ? `${it.quantity > 1 ? `${it.quantity}× ` : ""}${it.name} (${formatMoney(it.subtotal)})`
          : `${it.quantity > 1 ? `${it.quantity}× ` : ""}${it.name}`
      );
      finalDesc = summaryParts.join(" + ") + (finalDesc ? ` · ${finalDesc}` : "");
    }

    if (!finalDesc) {
      finalDesc =
        category === "stay"
          ? `Renovación estadía (${hoursRequested}h)`
          : CATEGORY_META[category].label;
    }

    onCreateOrder({
      admissionId: adm?.id ?? null,
      patientName: resolvedPatient,
      bedCode: bed?.code ?? "",
      category,
      description: finalDesc,
      items: finalItems,
      estimatedAmount: finalAmount,
      hoursRequested: category === "stay" || category === "mixed" ? Number(hoursRequested) || 0 : 0,
      doctorName: category === "visit" ? doctorName : undefined,
      priority,
      requestedByName: requestedBy.trim().toUpperCase(),
      notes,
    });
    setCreateOpen(false);
  };

  const handleCollectClick = (order: PaymentOrder) => {
    const canRouteToVoucher =
      Boolean(order.admissionId) &&
      activeAdmissions.some((a) => a.id === order.admissionId) &&
      ["stay", "consumption", "visit", "imaging", "mixed"].includes(order.category);

    if (canRouteToVoucher) {
      onCollectInVoucherModal(order);
      return;
    }

    setDirectPayOrder(order);
    setPayReceipt(nextReceiptSuggestion);
    setPayAmount(order.estimatedAmount.toFixed(2));
    setPayOperator(defaultUser || "");
  };

  const submitDirectPay = (printAfter: boolean) => {
    if (!directPayOrder || !payReceipt.trim() || !payOperator.trim()) return;
    const finalAmt = Number(payAmount) || directPayOrder.estimatedAmount;
    const cleanRec = payReceipt.trim();
    const cleanOp = payOperator.trim().toUpperCase();
    onMarkOrderPaidDirect(directPayOrder.id, {
      receiptNumber: cleanRec,
      paidByName: cleanOp,
      finalAmount: finalAmt,
    });
    const slip = printAfter
      ? buildOrderSlipA5(directPayOrder, {
          mode: "comprobante",
          receiptNumber: cleanRec,
          amount: finalAmt,
          paidByName: cleanOp,
        })
      : null;
    setDirectPayOrder(null);
    if (slip) onPrintA5(slip);
  };

  const handleConfirmDirectPay = (e: React.FormEvent) => {
    e.preventDefault();
    submitDirectPay(false);
  };

  return (
    <div className="space-y-5">
      {/* Cabecera */}
      <div className="rounded-3xl border border-slate-200 bg-brand-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-brand-navy">
              Coordinación Enfermería → Caja
            </span>
            <h2 className="mt-0.5 font-heading text-lg font-bold text-slate-900 sm:text-xl">
              Órdenes a Pagar
            </h2>
            <p className="text-xs text-slate-500">
              Enfermería emite órdenes de cobro (procedimientos, estudios de imagen, estadía, vacunas o dispositivos) y Caja las cobra convirtiéndolas en comprobantes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-2xl border border-brand-gold-border bg-brand-gold-soft px-4 py-2 text-right">
              <p className="text-[10px] font-semibold uppercase text-brand-gold-dark">
                Pendientes: {summary.pendingCount}
                {summary.urgentCount > 0 ? ` · ${summary.urgentCount} urgente(s)` : ""}
              </p>
              <p className="tabular-clock font-heading text-lg font-bold text-brand-burgundy">
                {formatMoney(summary.pendingTotal)}
              </p>
            </div>
            {canCreateOrder && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 rounded-xl bg-brand-burgundy px-4 py-3 font-heading text-xs font-bold uppercase text-white shadow-xs transition hover:bg-brand-burgundy-dark"
              >
                <Plus className="h-4 w-4 text-brand-gold" />
                Nueva Orden a Pagar
              </button>
            )}
          </div>
        </div>

        {/* Filtros */}
        <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "pendiente" as const, label: `Pendientes (${summary.pendingCount})` },
              { id: "pagada" as const, label: `Pagadas (${summary.paidCount})` },
              { id: "cancelada" as const, label: "Canceladas" },
              { id: "all" as const, label: "Todas" },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  statusFilter === st.id
                    ? "bg-brand-navy text-white"
                    : "bg-brand-neutral text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {st.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setPriorityFilter(priorityFilter === "urgente" ? "all" : "urgente")}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                priorityFilter === "urgente"
                  ? "bg-brand-burgundy text-white"
                  : "border border-brand-burgundy-border bg-brand-burgundy-soft text-brand-burgundy"
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Solo Urgentes
            </button>
          </div>

          <div className="relative min-w-[220px] sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar orden, paciente o concepto..."
              className="w-full rounded-xl border border-slate-200 bg-brand-neutral py-1.5 pr-3 pl-8 text-xs font-medium text-slate-800 focus:border-brand-cyan focus:bg-brand-white focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* ESTADÍAS AUTOMÁTICAS ACUMULADAS PENDIENTES DE PAGO */}
      {accumulatedStays.length > 0 && (
        <div className="overflow-hidden rounded-3xl border-2 border-brand-gold bg-brand-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-gold-border bg-brand-gold-soft px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <Clock className="h-5 w-5 text-brand-burgundy" />
              <div>
                <h3 className="font-heading text-sm font-bold text-brand-burgundy sm:text-base">
                  Estadías Automáticas Acumuladas Pendientes de Pago ({accumulatedStays.length} pcte.)
                </h3>
                <p className="text-[11px] text-slate-600">
                  Se acumulan automáticamente cada 24h por paciente hasta ser pagadas · Comprobación en Caja: solo N° Comprobante y Valor.
                </p>
              </div>
            </div>
            <span className="tabular-clock rounded-xl bg-brand-burgundy px-3.5 py-1.5 text-sm font-bold text-white">
              {formatMoney(accumulatedStays.reduce((s, x) => s + x.accrual.pendingAmount, 0))}
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {accumulatedStays.map(({ adm, accrual, bed, room }) => (
              <div
                key={adm.id}
                className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-brand-navy-soft px-2 py-0.5 text-[10px] font-bold text-brand-navy">
                      {room ? `${room.name} · ` : ""}
                      {bed?.code ?? "Hospitalización"}
                    </span>
                    <span className="rounded-full bg-brand-burgundy px-2.5 py-0.5 text-[10px] font-bold text-white">
                      {accrual.pendingCount} estadía(s) · {accrual.pendingHours}h acumuladas
                    </span>
                  </div>
                  <p className="mt-1 font-heading text-sm font-bold text-slate-900">
                    {adm.patientName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Facturar a: <strong>{adm.billingClientName || adm.patientName}</strong> · Tarifa 24h:{" "}
                    {formatMoney(adm.blockRate)}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <span className="tabular-clock rounded-xl border border-brand-gold-border bg-brand-gold-soft px-3 py-1.5 text-sm font-bold text-brand-burgundy">
                    {formatMoney(accrual.pendingAmount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onPrintPendingStayA5(adm.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-brand-navy-border bg-brand-white px-3 py-2 text-xs font-bold text-brand-navy hover:bg-brand-navy-soft"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Imprimir A5
                  </button>
                  {canCollectOrder && (
                    <button
                      type="button"
                      onClick={() => onOpenQuickStayPay(adm.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand-burgundy px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-brand-burgundy-dark"
                    >
                      <CreditCard className="h-3.5 w-3.5 text-brand-gold" />
                      Registrar Pago
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Listado de órdenes */}
      {filteredOrders.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-brand-neutral/60 px-6 py-12 text-center">
          <ClipboardList className="mx-auto h-9 w-9 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-600">
            No hay órdenes a pagar en esta vista.
          </p>
          {canCreateOrder && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-brand-burgundy px-4 py-2 text-xs font-bold text-white hover:bg-brand-burgundy-dark"
            >
              <Plus className="h-4 w-4 text-brand-gold" />
              Crear primera orden a pagar
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((order) => {
            const catMeta = CATEGORY_META[order.category] ?? CATEGORY_META.consumption;
            const isPending = order.status === "pendiente";
            const isUrgent = order.priority === "urgente" && isPending;
            return (
              <div
                key={order.id}
                className={`rounded-2xl border bg-brand-white p-4 shadow-xs transition ${
                  isUrgent
                    ? "border-brand-burgundy ring-1 ring-brand-burgundy/25"
                    : order.status === "cancelada"
                      ? "border-slate-200 opacity-60"
                      : "border-slate-200"
                }`}
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-brand-neutral px-2 py-0.5 font-mono text-xs font-bold text-slate-800 ring-1 ring-slate-200">
                        {order.orderNumber}
                      </span>
                      {order.priority === "urgente" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-burgundy px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
                          <AlertTriangle className="h-3 w-3 text-brand-gold" />
                          Urgente
                        </span>
                      )}
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${catMeta.cls}`}
                      >
                        {catMeta.label}
                      </span>
                      {order.bedCode && (
                        <span className="rounded-md bg-brand-navy-soft px-2 py-0.5 text-[10px] font-bold text-brand-navy">
                          Cama {order.bedCode}
                        </span>
                      )}
                      <span className="text-[11px] text-slate-400">
                        {formatDateDDMMYY(order.createdAt)} {formatTimeOnly(order.createdAt)} · Solicitó:{" "}
                        <strong className="uppercase text-slate-600">{order.requestedByName}</strong>
                      </span>
                    </div>

                    <p className="font-heading text-sm font-bold text-slate-900">
                      {order.patientName}
                    </p>
                    <p className="text-xs font-medium text-slate-700">
                      {order.description}
                      {order.doctorName ? ` · Médico: ${order.doctorName}` : ""}
                      {order.hoursRequested > 0 ? ` (+${order.hoursRequested}h)` : ""}
                    </p>

                    {order.items.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {order.items.map((it) => (
                          <span
                            key={it.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-brand-cyan-border bg-brand-cyan-soft px-2 py-0.5 text-[10px] font-semibold text-brand-navy"
                          >
                            <span className="font-bold text-brand-cyan-dark">{it.modality}</span>
                            <span>
                              {it.quantity > 1 ? `${it.quantity}× ` : ""}
                              {it.name}
                            </span>
                            <span className="font-bold text-brand-burgundy">
                              {formatMoney(it.subtotal)}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}

                    {order.notes && (
                      <p className="text-[11px] italic text-slate-500">Nota: {order.notes}</p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2.5 lg:flex-col lg:items-end">
                    <div className="tabular-clock rounded-xl border border-brand-gold-border bg-brand-gold-soft px-3.5 py-1.5 text-base font-bold text-brand-burgundy">
                      {formatMoney(order.estimatedAmount)}
                    </div>

                    {isPending ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPrintA5(buildOrderSlipA5(order))}
                          className="inline-flex items-center gap-1 rounded-xl border border-brand-navy-border bg-brand-white px-2.5 py-2 text-xs font-bold text-brand-navy hover:bg-brand-navy-soft"
                          title="Imprimir orden de pago en formato A5"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          A5
                        </button>
                        {canCollectOrder ? (
                          <button
                            type="button"
                            onClick={() => handleCollectClick(order)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-brand-navy-dark"
                          >
                            <CreditCard className="h-3.5 w-3.5 text-brand-gold" />
                            Cobrar en Caja
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-brand-gold-border bg-brand-gold-soft px-2.5 py-1 text-[10px] font-bold text-brand-gold-dark">
                            <Clock className="h-3 w-3" />
                            Esperando cobro en Caja
                          </span>
                        )}
                        {(canCreateOrder || canCollectOrder) && (
                          <button
                            type="button"
                            onClick={() => onCancelOrder(order.id)}
                            className="rounded-xl border border-brand-burgundy-border bg-brand-burgundy-soft p-2 text-brand-burgundy hover:bg-brand-burgundy hover:text-white"
                            title="Cancelar orden"
                          >
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ) : order.status === "pagada" ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPrintA5(buildOrderSlipA5(order))}
                          className="inline-flex items-center gap-1 rounded-xl border border-brand-navy-border bg-brand-white px-2.5 py-1.5 text-[11px] font-bold text-brand-navy hover:bg-brand-navy-soft"
                          title="Imprimir comprobante A5"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          A5
                        </button>
                        <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-800">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>
                            PAGADA · #{order.receiptNumber}
                            {order.paidByName ? ` (${order.paidByName})` : ""}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-[10px] font-bold uppercase text-slate-500">
                        Cancelada
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL: CREAR NUEVA ORDEN A PAGAR (ENFERMERÍA -> CAJA) */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-xs sm:items-center sm:p-5">
          <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-brand-white shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b-2 border-brand-gold bg-brand-burgundy px-6 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <ClipboardList className="h-5 w-5 text-brand-gold" />
                <div>
                  <h3 className="font-heading text-base font-bold">
                    Nueva Orden a Pagar (Enviar a Caja)
                  </h3>
                  <p className="text-xs text-white/80">
                    Solicita el cobro de procedimientos, imagenología, estadía, visitas, Holter o vacunas
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl p-2 text-white/80 hover:bg-white/15"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitOrder} className="flex-1 space-y-4 overflow-y-auto p-6">
              {/* Origen del paciente */}
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-brand-neutral p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase text-brand-navy">
                    1. Paciente
                  </span>
                  <div className="inline-flex rounded-xl border border-slate-200 bg-brand-white p-0.5">
                    <button
                      type="button"
                      onClick={() => setPatientSource("hospitalized")}
                      className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                        patientSource === "hospitalized"
                          ? "bg-brand-navy text-white"
                          : "text-slate-600"
                      }`}
                    >
                      Hospitalizado ({activeAdmissions.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPatientSource("external")}
                      className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                        patientSource === "external"
                          ? "bg-brand-navy text-white"
                          : "text-slate-600"
                      }`}
                    >
                      Ambulatorio / Externo
                    </button>
                  </div>
                </div>

                {patientSource === "hospitalized" && activeAdmissions.length > 0 ? (
                  <select
                    required
                    value={selectedAdmId}
                    onChange={(e) => setSelectedAdmId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-brand-white px-3 py-2 text-sm font-semibold"
                  >
                    {activeAdmissions.map((adm) => {
                      const bed = adm.bedId ? bedById.get(adm.bedId) : undefined;
                      return (
                        <option key={adm.id} value={adm.id}>
                          [{bed?.code ?? "Sin cama"}] {adm.patientName}
                        </option>
                      );
                    })}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    value={externalPatient}
                    onChange={(e) => setExternalPatient(e.target.value)}
                    placeholder="Nombre completo del paciente ambulatorio..."
                    className="w-full rounded-xl border border-slate-300 bg-brand-white px-3 py-2 text-sm font-semibold"
                  />
                )}
              </div>

              {/* Categoría + Prioridad */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-8">
                  <label className="mb-1.5 block text-xs font-bold uppercase text-slate-600">
                    2. Concepto / Área de la Orden
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        "consumption",
                        "imaging",
                        "stay",
                        "visit",
                        "holter",
                        "vaccine",
                      ] as PaymentOrderCategory[]
                    ).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setCategory(cat);
                          if (cat === "stay") {
                            const adm = activeAdmissions.find((a) => a.id === selectedAdmId);
                            const rate = adm?.blockRate ?? 35;
                            setEstimatedAmount(String(rate));
                            setDescription("Renovación estadía hospitalaria (24h)");
                          } else if (cat === "visit") {
                            setEstimatedAmount("50");
                            setDescription("Visita Médica");
                          }
                        }}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                          category === cat
                            ? "border-brand-navy bg-brand-navy text-white"
                            : "border-slate-200 bg-brand-white text-slate-700 hover:bg-brand-navy-soft"
                        }`}
                      >
                        {CATEGORY_META[cat].label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1.5 block text-xs font-bold uppercase text-slate-600">
                    Prioridad
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPriority("normal")}
                      className={`rounded-xl border py-1.5 text-xs font-bold ${
                        priority === "normal"
                          ? "border-brand-navy bg-brand-navy text-white"
                          : "border-slate-200 bg-brand-white text-slate-600"
                      }`}
                    >
                      Normal
                    </button>
                    <button
                      type="button"
                      onClick={() => setPriority("urgente")}
                      className={`rounded-xl border py-1.5 text-xs font-bold ${
                        priority === "urgente"
                          ? "border-brand-burgundy bg-brand-burgundy text-white"
                          : "border-brand-burgundy-border bg-brand-burgundy-soft text-brand-burgundy"
                      }`}
                    >
                      Urgente
                    </button>
                  </div>
                </div>
              </div>

              {/* Selector multi-estudio cuando es Imagenología */}
              {category === "imaging" && (
                <div className="space-y-3 rounded-2xl border border-brand-cyan-border bg-brand-cyan-soft/50 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase text-brand-navy">
                    <Scan className="h-4 w-4 text-brand-cyan" />
                    Seleccionar estudios de Imagenología (tarifario Supabase)
                  </div>
                  <input
                    type="text"
                    value={imgSearch}
                    onChange={(e) => setImgSearch(e.target.value)}
                    placeholder="Buscar estudio (TAC, IRM, RX, ECO, Contraste)..."
                    className="w-full rounded-xl border border-brand-cyan-border bg-brand-white px-3 py-2 text-xs font-medium"
                  />
                  <div className="max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-brand-cyan-border bg-brand-white">
                    {filteredImaging.map((st) => (
                      <div
                        key={st.id}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-brand-cyan-soft/50"
                      >
                        <div className="min-w-0 truncate">
                          <span className="mr-1.5 rounded bg-brand-navy-soft px-1.5 py-0.5 text-[10px] font-bold text-brand-navy">
                            {st.modality}
                          </span>
                          <span className="font-semibold text-slate-800">{st.name}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="tabular-clock font-bold text-slate-700">
                            {formatMoney(st.defaultPrice)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAddOrderImg(st)}
                            className="rounded-lg bg-brand-cyan px-2 py-0.5 text-[11px] font-bold text-white hover:bg-brand-cyan-dark"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  {orderImgItems.length > 0 && (
                    <div className="space-y-1.5 rounded-xl border border-slate-200 bg-brand-white p-3">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>Estudios en la orden ({orderImgItems.length})</span>
                        <span className="text-brand-burgundy">Total: {formatMoney(imgItemsTotal)}</span>
                      </div>
                      {orderImgItems.map((it) => (
                        <div
                          key={it.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-brand-neutral px-2.5 py-1.5 text-xs"
                        >
                          <span className="font-semibold text-slate-800">
                            [{it.modality}] {it.name}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setOrderImgItems((prev) =>
                                  prev.map((x) =>
                                    x.id === it.id
                                      ? {
                                          ...x,
                                          quantity: Math.max(1, x.quantity - 1),
                                          subtotal: Number(
                                            (Math.max(1, x.quantity - 1) * x.unitPrice).toFixed(2)
                                          ),
                                        }
                                      : x
                                  )
                                )
                              }
                              className="rounded border border-slate-300 bg-white p-0.5"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="font-bold">{it.quantity}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setOrderImgItems((prev) =>
                                  prev.map((x) =>
                                    x.id === it.id
                                      ? {
                                          ...x,
                                          quantity: x.quantity + 1,
                                          subtotal: Number(
                                            ((x.quantity + 1) * x.unitPrice).toFixed(2)
                                          ),
                                        }
                                      : x
                                  )
                                )
                              }
                              className="rounded border border-slate-300 bg-white p-0.5"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                            <span className="tabular-clock font-bold text-brand-burgundy">
                              {formatMoney(it.subtotal)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setOrderImgItems((prev) => prev.filter((x) => x.id !== it.id))
                              }
                              className="text-brand-burgundy hover:opacity-70"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {category === "stay" && (
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { h: "12", label: "Media estancia (12h)" },
                    { h: "24", label: "1 día (24h)" },
                    { h: "48", label: "2 días (48h)" },
                  ].map((opt) => (
                    <button
                      key={opt.h}
                      type="button"
                      onClick={() => {
                        setHoursRequested(opt.h);
                        const adm = activeAdmissions.find((a) => a.id === selectedAdmId);
                        const rate = adm?.blockRate ?? 35;
                        setEstimatedAmount(String(Number(((rate / 24) * Number(opt.h)).toFixed(2))));
                        setDescription(`Renovación estadía (${opt.h}h)`);
                      }}
                      className={`rounded-xl border py-2 text-xs font-bold ${
                        hoursRequested === opt.h
                          ? "border-brand-navy bg-brand-navy text-white"
                          : "border-slate-200 bg-brand-white text-slate-700"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {category === "visit" && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">Médico</label>
                  <select
                    value={doctorName}
                    onChange={(e) => setDoctorName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-brand-white px-3 py-2 text-sm font-semibold"
                  >
                    {doctors.map((d) => (
                      <option key={d.id} value={d.fullName}>
                        {d.fullName} — {d.specialty} (${d.defaultVisitFee})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-8">
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    {category === "imaging"
                      ? "Observación / detalle adicional (opcional)"
                      : "Descripción de la orden a cobrar *"}
                  </label>
                  <input
                    type="text"
                    required={category !== "imaging" || orderImgItems.length === 0}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Ej. Oxígeno 6h + Kit nebulización / Vacuna Influenza / Holter 24h"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    Valor estimado ($ USD)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={category === "imaging" && orderImgItems.length > 0 ? imgItemsTotal : estimatedAmount}
                    disabled={category === "imaging" && orderImgItems.length > 0}
                    onChange={(e) => setEstimatedAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    Indicaciones para Caja (opcional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej. Familiar ya en ventanilla / factura a tercero"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <OperatorSelect
                    operators={operators}
                    value={requestedBy}
                    onChange={setRequestedBy}
                    label="Emitida por (Enfermería / Usuario) *"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-brand-burgundy py-3.5 font-heading text-sm font-bold uppercase text-white shadow-xs transition hover:bg-brand-burgundy-dark"
              >
                Enviar Orden a Pagar a Caja
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL COBRO DIRECTO PARA ÓRDENES AMBULATORIAS / HOLTER / VACUNA */}
      {directPayOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-brand-white shadow-2xl">
            <div className="flex items-center justify-between border-b-2 border-brand-gold bg-brand-navy px-5 py-4 text-white">
              <div>
                <h3 className="font-heading text-sm font-bold">
                  Cobrar Orden {directPayOrder.orderNumber}
                </h3>
                <p className="text-[11px] text-white/80">{directPayOrder.patientName}</p>
              </div>
              <button
                type="button"
                onClick={() => setDirectPayOrder(null)}
                className="rounded-lg p-1.5 text-white/80 hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmDirectPay} className="space-y-3.5 p-5">
              <p className="rounded-xl bg-brand-neutral px-3 py-2 text-xs font-semibold text-slate-700">
                {directPayOrder.description}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    # Comprobante *
                  </label>
                  <input
                    type="text"
                    required
                    value={payReceipt}
                    onChange={(e) => setPayReceipt(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    Valor cobrado ($) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </div>
              </div>
              <OperatorSelect
                operators={operators}
                value={payOperator}
                onChange={setPayOperator}
                label="Cobrado por (Caja) *"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="submit"
                  className="w-full rounded-xl bg-brand-burgundy py-3 font-heading text-xs font-bold uppercase text-white hover:bg-brand-burgundy-dark"
                >
                  Confirmar Cobro
                </button>
                <button
                  type="button"
                  onClick={() => submitDirectPay(true)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand-navy py-3 font-heading text-xs font-bold uppercase text-white hover:bg-brand-navy-dark"
                >
                  <Printer className="h-3.5 w-3.5 text-brand-gold" />
                  Cobrar e Imprimir A5
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
