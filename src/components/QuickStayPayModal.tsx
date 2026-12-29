"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Printer, Receipt, X } from "lucide-react";
import type { Admission, Bed, NewVoucherInput, Room } from "@/types/hospital";
import type { PaymentSlipA5Data } from "@/components/PaymentSlipA5Modal";
import {
  formatDateDDMMYY,
  formatMoney,
  formatTimeOnly,
  getCurrentShift,
  getPendingStayAccruals,
  STAY_BLOCK_HOURS,
} from "@/lib/time";

interface QuickStayPayModalProps {
  admission: Admission | null;
  beds: Bed[];
  rooms: Room[];
  nowMs: number;
  nextReceiptSuggestion: string;
  activeUserName: string;
  onClose: () => void;
  onPayStay: (input: NewVoucherInput) => void;
  onOpenPrintA5: (data: PaymentSlipA5Data) => void;
}

/**
 * Liquidación rápida de estadías automáticas acumuladas:
 * El único dato de comprobación requerido para confirmar el pago es
 * el N° de Comprobante y el Valor ($), con impresión directa en formato A5.
 */
export function QuickStayPayModal({
  admission,
  beds,
  rooms,
  nowMs,
  nextReceiptSuggestion,
  activeUserName,
  onClose,
  onPayStay,
  onOpenPrintA5,
}: QuickStayPayModalProps) {
  const [blocksToPay, setBlocksToPay] = useState<number>(1);
  const [receiptNumber, setReceiptNumber] = useState("");
  const [amount, setAmount] = useState("");

  const accrual = admission
    ? getPendingStayAccruals(
        { status: admission.status, paidUntil: admission.paidUntil, blockRate: admission.blockRate },
        nowMs
      )
    : null;

  useEffect(() => {
    if (!admission || !accrual) return;
    const defaultBlocks = Math.max(1, accrual.pendingCount);
    setBlocksToPay(defaultBlocks);
    setReceiptNumber(nextReceiptSuggestion);
    setAmount(Number((defaultBlocks * admission.blockRate).toFixed(2)).toFixed(2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admission?.id]);

  if (!admission || !accrual) return null;

  const bed = beds.find((b) => b.id === admission.bedId);
  const room = bed ? rooms.find((r) => r.id === bed.roomId) : undefined;
  const roomLabel = room ? `${room.name}${bed ? ` (${bed.code})` : ""}` : "Hospitalización";

  const selectedHours = Number((blocksToPay * STAY_BLOCK_HOURS).toFixed(2));
  const selectedPeriods = accrual.pendingBlocks.slice(
    0,
    Math.max(1, Math.ceil(blocksToPay))
  );

  const handleSelectBlocks = (numBlocks: number) => {
    setBlocksToPay(numBlocks);
    setAmount(Number((numBlocks * admission.blockRate).toFixed(2)).toFixed(2));
  };

  const buildSlipData = (mode: "orden" | "comprobante"): PaymentSlipA5Data => {
    const numericAmt = Number(amount) || 0;
    const isHalf = blocksToPay === 0.5;
    const lines =
      selectedPeriods.length > 0 && !isHalf
        ? selectedPeriods.map((blk, idx) => ({
            concept: `Estadía Hospitalaria 24h (#${blk.index})`,
            detail: `${formatDateDDMMYY(blk.periodStartIso)} ${formatTimeOnly(blk.periodStartIso)} → ${formatDateDDMMYY(blk.periodEndIso)} ${formatTimeOnly(blk.periodEndIso)}`,
            quantity: 1,
            amount:
              idx === selectedPeriods.length - 1 && selectedPeriods.length === 1
                ? numericAmt
                : blk.amount,
          }))
        : [
            {
              concept: isHalf
                ? "Media Estadía Hospitalaria (12h)"
                : `Estadía Hospitalaria (${selectedHours}h)`,
              detail: `${roomLabel} · Tarifa 24h: ${formatMoney(admission.blockRate)}`,
              quantity: 1,
              amount: numericAmt,
            },
          ];

    return {
      mode,
      documentNumber:
        mode === "comprobante"
          ? receiptNumber.trim() || nextReceiptSuggestion
          : `EST-${formatDateDDMMYY(new Date(nowMs).toISOString()).replaceAll("/", "")}`,
      patientName: admission.patientName,
      billingClientName: admission.billingClientName || admission.patientName,
      documentId: admission.documentId,
      medicalRecordNumber: admission.medicalRecordNumber,
      roomLabel,
      doctorName: admission.attendingDoctor,
      stayPeriodSummary:
        selectedPeriods.length > 0 && !isHalf
          ? `${formatDateDDMMYY(selectedPeriods[0].periodStartIso)} → ${formatDateDDMMYY(selectedPeriods[selectedPeriods.length - 1].periodEndIso)} (${selectedHours}h)`
          : `${selectedHours} horas`,
      lines,
      totalAmount: numericAmt,
      receiptNumber: mode === "comprobante" ? receiptNumber.trim() || nextReceiptSuggestion : undefined,
      recordedByName: activeUserName || "CAJA",
      issuedAtIso: new Date(nowMs).toISOString(),
    };
  };

  const submitPayment = (printAfter: boolean) => {
    const cleanReceipt = receiptNumber.trim();
    const numericAmt = Number(amount);
    if (!cleanReceipt || !Number.isFinite(numericAmt) || numericAmt < 0) return;

    const desc =
      blocksToPay === 0.5
        ? "Pago media estadía automática (12h)"
        : blocksToPay === 1
          ? `Pago estadía automática (24h)`
          : `Pago estadías acumuladas (${blocksToPay} × 24h = ${selectedHours}h)`;

    onPayStay({
      receiptNumber: cleanReceipt,
      admissionId: admission.id,
      kind: "stay",
      description: desc,
      amount: numericAmt,
      hoursToAdd: selectedHours,
      recordedByName: (activeUserName || "CAJA").toUpperCase(),
      shift: getCurrentShift(),
    });

    const slip = printAfter ? buildSlipData("comprobante") : null;
    onClose();
    if (slip) {
      onOpenPrintA5(slip);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/45 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-brand-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b-2 border-brand-gold bg-brand-burgundy px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <Clock className="h-5 w-5 text-brand-gold" />
            <div>
              <h3 className="font-heading text-base font-bold">
                Pago de Estadías Acumuladas
              </h3>
              <p className="text-xs text-white/80">
                {admission.patientName} · {roomLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-white/80 hover:bg-white/15"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitPayment(false);
          }}
          className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6"
        >
          {/* Resumen de estadías acumuladas automáticamente */}
          <div className="space-y-2 rounded-2xl border border-brand-gold-border bg-brand-gold-soft/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-brand-gold-dark">
                  Estadías acumuladas pendientes
                </p>
                <p className="font-heading text-sm font-bold text-brand-burgundy">
                  {accrual.pendingCount > 0
                    ? `${accrual.pendingCount} estadía(s) de 24h (${accrual.pendingHours}h) · ${formatMoney(accrual.pendingAmount)}`
                    : "Paciente al día (adelantar estadía)"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenPrintA5(buildSlipData("orden"))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-brand-navy-border bg-brand-white px-3 py-1.5 text-xs font-bold text-brand-navy hover:bg-brand-navy-soft"
              >
                <Printer className="h-3.5 w-3.5" />
                Orden A5
              </button>
            </div>

            {accrual.pendingBlocks.length > 0 && (
              <div className="max-h-32 space-y-1 overflow-y-auto pt-1">
                {accrual.pendingBlocks.map((blk) => (
                  <div
                    key={blk.index}
                    className="flex items-center justify-between rounded-lg bg-brand-white px-2.5 py-1.5 text-[11px] ring-1 ring-brand-gold-border/60"
                  >
                    <span className="font-semibold text-slate-700">
                      <strong>#{blk.index}</strong> · {formatDateDDMMYY(blk.periodStartIso)}{" "}
                      {formatTimeOnly(blk.periodStartIso)} → {formatDateDDMMYY(blk.periodEndIso)}{" "}
                      {formatTimeOnly(blk.periodEndIso)}
                    </span>
                    <span className="tabular-clock font-bold text-brand-burgundy">
                      {formatMoney(blk.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Selector de cuántas estadías cancelar ahora */}
          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase text-slate-600">
              Estadías a cancelar en este comprobante
            </label>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => handleSelectBlocks(0.5)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                  blocksToPay === 0.5
                    ? "border-brand-navy bg-brand-navy text-white"
                    : "border-slate-200 bg-brand-white text-slate-700 hover:bg-brand-neutral"
                }`}
              >
                Media (12h)
              </button>
              <button
                type="button"
                onClick={() => handleSelectBlocks(1)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                  blocksToPay === 1
                    ? "border-brand-navy bg-brand-navy text-white"
                    : "border-slate-200 bg-brand-white text-slate-700 hover:bg-brand-neutral"
                }`}
              >
                1 estadía (24h)
              </button>
              {accrual.pendingCount > 1 && (
                <button
                  type="button"
                  onClick={() => handleSelectBlocks(accrual.pendingCount)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                    blocksToPay === accrual.pendingCount
                      ? "border-brand-burgundy bg-brand-burgundy text-white"
                      : "border-brand-burgundy-border bg-brand-burgundy-soft text-brand-burgundy"
                  }`}
                >
                  Todas ({accrual.pendingCount} × 24h · {formatMoney(accrual.pendingAmount)})
                </button>
              )}
            </div>
          </div>

          {/* ÚNICOS 2 DATOS DE COMPROBACIÓN: N° COMPROBANTE + VALOR */}
          <div className="rounded-2xl border-2 border-brand-navy-border bg-brand-navy-soft/50 p-4">
            <p className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-navy">
              <Receipt className="h-4 w-4 text-brand-cyan" />
              Comprobación de Pago (únicos datos requeridos)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  N° Comprobante *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={receiptNumber}
                  onChange={(e) => setReceiptNumber(e.target.value)}
                  placeholder="001-0465"
                  className="w-full rounded-xl border border-brand-navy-border bg-brand-white px-3 py-2.5 font-mono text-sm font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Valor ($ USD) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="tabular-clock w-full rounded-xl border border-brand-navy-border bg-brand-white px-3 py-2.5 text-sm font-black text-brand-burgundy"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-burgundy px-4 py-3 font-heading text-xs font-bold uppercase text-white shadow-xs transition hover:bg-brand-burgundy-dark"
            >
              <CheckCircle2 className="h-4 w-4 text-brand-gold" />
              Confirmar Pago
            </button>
            <button
              type="button"
              onClick={() => submitPayment(true)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3 font-heading text-xs font-bold uppercase text-white shadow-xs transition hover:bg-brand-navy-dark"
            >
              <Printer className="h-4 w-4 text-brand-cyan-border" />
              Pagar e Imprimir A5
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
