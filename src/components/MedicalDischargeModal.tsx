"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  CreditCard,
  Download,
  FileText,
  Printer,
  X,
} from "lucide-react";
import type {
  Admission,
  Bed,
  DischargeInput,
  DischargeType,
  Operator,
  PaymentOrder,
  Room,
  Voucher,
} from "@/types/hospital";
import {
  formatDateDDMMYY,
  formatMoney,
  formatTimeOnly,
  getElapsedStay,
  getPatientPendingBilling,
} from "@/lib/time";
import { exportDischargeFinalReportXlsx } from "@/lib/excel-export";
import { HospitalReportTemplate } from "@/components/HospitalReportTemplate";
import { OperatorSelect } from "@/components/OperatorSelect";

interface MedicalDischargeModalProps {
  admission: Admission | null;
  beds: Bed[];
  rooms: Room[];
  vouchers: Voucher[];
  paymentOrders: PaymentOrder[];
  operators: Operator[];
  nowMs: number;
  defaultUser?: string;
  canCreateVoucher: boolean;
  onClose: () => void;
  onConfirmDischarge: (input: DischargeInput) => Admission | null;
  onOpenQuickStayPay: (admissionId: string) => void;
  onPrintPendingStayA5: (admissionId: string) => void;
  onPrintOrderA5: (order: PaymentOrder) => void;
  onGoToPaymentOrders: () => void;
}

export function MedicalDischargeModal({
  admission,
  beds,
  rooms,
  vouchers,
  paymentOrders,
  operators,
  nowMs,
  defaultUser = "",
  canCreateVoucher,
  onClose,
  onConfirmDischarge,
  onOpenQuickStayPay,
  onPrintPendingStayA5,
  onPrintOrderA5,
  onGoToPaymentOrders,
}: MedicalDischargeModalProps) {
  const [dischargedAdmission, setDischargedAdmission] = useState<Admission | null>(null);
  const [dischargeType, setDischargeType] = useState<DischargeType>("");
  const [finalDiagnosis, setFinalDiagnosis] = useState("");
  const [clinicalSummary, setClinicalSummary] = useState("");
  const [postDischargeInstructions, setPostDischargeInstructions] = useState("");
  const [authorizingDoctor, setAuthorizingDoctor] = useState("");
  const [dischargedByUser, setDischargedByUser] = useState("");
  const [acknowledgePendingBilling, setAcknowledgePendingBilling] = useState(false);

  useEffect(() => {
    if (!admission) {
      setDischargedAdmission(null);
      return;
    }
    if (admission.status === "discharged" && admission.dischargeReport) {
      setDischargedAdmission(admission);
    } else {
      setDischargedAdmission(null);
      setDischargeType("");
      setFinalDiagnosis(admission.diagnosis);
      setClinicalSummary(
        "Paciente evoluciona favorablemente durante su estadía hospitalaria, hemodinámicamente estable, afebril y apto para egreso."
      );
      setPostDischargeInstructions(
        "Reposo relativo, hidratación adecuada y control médico en 7 días o acudir a urgencias ante signos de alarma."
      );
      setAuthorizingDoctor(admission.attendingDoctor);
      setDischargedByUser(defaultUser || "");
      setAcknowledgePendingBilling(false);
    }
  }, [admission, defaultUser]);

  const activeTarget = dischargedAdmission ?? admission;

  const pendingBilling = useMemo(() => {
    if (!admission || dischargedAdmission) return null;
    return getPatientPendingBilling(admission, paymentOrders, nowMs);
  }, [admission, dischargedAdmission, paymentOrders, nowMs]);

  useEffect(() => {
    setAcknowledgePendingBilling(false);
  }, [admission?.id, pendingBilling?.totalPendingAmount]);

  const billing = useMemo(() => {
    if (!activeTarget) {
      return {
        vouchers: [] as Voucher[],
        stayTotal: 0,
        procTotal: 0,
        visitsTotal: 0,
        visitsCount: 0,
        imagingTotal: 0,
        grandTotal: 0,
      };
    }
    const pVouchers = vouchers.filter((v) => v.admissionId === activeTarget.id && !v.voided);
    const stayTotal = pVouchers
      .filter((v) => v.kind === "stay" || v.kind === "mixed")
      .reduce((s, v) => s + v.amount, 0);
    const procTotal = pVouchers
      .filter((v) => v.kind === "consumption")
      .reduce((s, v) => s + v.amount, 0);
    const visitItems = pVouchers.filter((v) => v.kind === "visit");
    const visitsTotal = visitItems.reduce((s, v) => s + v.amount, 0);
    const imagingTotal = pVouchers
      .filter((v) => v.kind === "imaging")
      .reduce((s, v) => s + v.amount, 0);
    return {
      vouchers: pVouchers,
      stayTotal,
      procTotal,
      visitsTotal,
      visitsCount: visitItems.length,
      imagingTotal,
      grandTotal: stayTotal + procTotal + visitsTotal + imagingTotal,
    };
  }, [activeTarget, vouchers]);

  if (!admission || !activeTarget) return null;

  const bed = beds.find((b) => b.id === activeTarget.bedId);
  const room = bed ? rooms.find((r) => r.id === bed.roomId) : undefined;
  const roomName = room?.name ?? "Hospitalización";
  const bedCode = bed?.code ?? "Egreso";

  const handleSubmitDischarge = (e: React.FormEvent) => {
    e.preventDefault();
    if (pendingBilling?.hasPendingBilling && !acknowledgePendingBilling) return;
    const result = onConfirmDischarge({
      admissionId: admission.id,
      dischargeType,
      finalDiagnosis,
      clinicalSummary,
      postDischargeInstructions,
      authorizingDoctor,
      dischargedByUser: dischargedByUser.trim() || defaultUser || "Admin",
    });
    if (result) {
      setDischargedAdmission(result);
    }
  };

  const report = dischargedAdmission?.dischargeReport;
  const stayEndMs = report?.dischargedAt
    ? new Date(report.dischargedAt).getTime()
    : Date.now();
  const totalElapsedStay = getElapsedStay(activeTarget.admittedAt, stayEndMs);

  return (
    <div className="print-only-container fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-2 backdrop-blur-xs sm:p-5 lg:p-6">
      <div className="print-only-container flex max-h-[95vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-rose-100 bg-white shadow-2xl">
        {/* Encabezado institucional Fundasen */}
        <div
          className={`no-print flex items-center justify-between border-b-2 border-brand-gold px-6 py-4 text-white ${
            report ? "bg-brand-navy" : "bg-brand-burgundy"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {report ? (
              <CheckCircle2 className="h-5 w-5 text-brand-gold" />
            ) : (
              <ClipboardCheck className="h-5 w-5 text-brand-gold" />
            )}
            <div>
              <h3 className="font-heading text-base font-bold">
                {report
                  ? `Informe Final de Alta Médica · ${report.reportNumber}`
                  : "Generar Alta Médica e Informe Final de Consumos"}
              </h3>
              <p className="text-[11px] text-white/80">
                {activeTarget.patientName} · {roomName} ({bedCode})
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

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto p-5 print:overflow-visible print:p-0 sm:p-6 lg:p-7">
          {!report ? (
            <form onSubmit={handleSubmitDischarge} className="space-y-4">
              {/* NOTIFICACIÓN DE FACTURACIÓN PENDIENTE ANTES DEL ALTA */}
              {pendingBilling && pendingBilling.hasPendingBilling ? (
                <div
                  role="alert"
                  className="space-y-3 rounded-2xl border-2 border-brand-burgundy bg-brand-burgundy-soft p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-brand-burgundy" />
                      <div>
                        <h4 className="font-heading text-sm font-bold uppercase tracking-wide text-brand-burgundy">
                          Atención: Facturación pendiente antes del alta
                        </h4>
                        <p className="text-xs font-medium text-slate-700">
                          Este paciente registra{" "}
                          {[
                            pendingBilling.stayAccrual.pendingCount > 0
                              ? `${pendingBilling.stayAccrual.pendingCount} día(s) / estadía(s) sin pagar`
                              : null,
                            pendingBilling.unpaidOrdersCount > 0
                              ? `${pendingBilling.unpaidOrdersCount} orden(es) de pago impaga(s)`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" y ")}
                          .
                        </p>
                      </div>
                    </div>
                    <span className="tabular-clock rounded-xl bg-brand-burgundy px-3.5 py-1.5 font-heading text-sm font-bold text-white shadow-xs">
                      Pendiente: {formatMoney(pendingBilling.totalPendingAmount)}
                    </span>
                  </div>

                  {/* Detalle 1: Días / estadías sin pagar */}
                  {pendingBilling.stayAccrual.pendingCount > 0 && (
                    <div className="space-y-2 rounded-xl border border-brand-gold bg-brand-white p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-brand-burgundy">
                          <Clock className="h-4 w-4 text-brand-gold-dark" />
                          <span>
                            Días / Estadías sin pagar: {pendingBilling.stayAccrual.pendingCount} × 24h (
                            {pendingBilling.stayAccrual.pendingHours}h) —{" "}
                            {formatMoney(pendingBilling.stayAccrual.pendingAmount)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onPrintPendingStayA5(admission.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-brand-navy-border bg-brand-white px-2.5 py-1 text-[11px] font-bold text-brand-navy hover:bg-brand-navy-soft"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            Orden A5
                          </button>
                          {canCreateVoucher && (
                            <button
                              type="button"
                              onClick={() => onOpenQuickStayPay(admission.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-brand-burgundy px-2.5 py-1 text-[11px] font-bold text-white hover:bg-brand-burgundy-dark"
                            >
                              <CreditCard className="h-3.5 w-3.5 text-brand-gold" />
                              Pagar Estadía(s)
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="max-h-24 space-y-1 overflow-y-auto">
                        {pendingBilling.stayAccrual.pendingBlocks.map((blk) => (
                          <div
                            key={blk.index}
                            className="flex items-center justify-between rounded-lg bg-brand-gold-soft/60 px-2.5 py-1 text-[11px]"
                          >
                            <span className="font-semibold text-slate-700">
                              <strong>Día #{blk.index}</strong> ·{" "}
                              {formatDateDDMMYY(blk.periodStartIso)}{" "}
                              {formatTimeOnly(blk.periodStartIso)} →{" "}
                              {formatDateDDMMYY(blk.periodEndIso)}{" "}
                              {formatTimeOnly(blk.periodEndIso)}
                            </span>
                            <span className="tabular-clock font-bold text-brand-burgundy">
                              {formatMoney(blk.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Detalle 2: Órdenes de pago impagas */}
                  {pendingBilling.unpaidOrdersCount > 0 && (
                    <div className="space-y-2 rounded-xl border border-brand-navy-border bg-brand-white p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-brand-navy">
                          <ClipboardList className="h-4 w-4 text-brand-cyan" />
                          <span>
                            Órdenes de pago impagas ({pendingBilling.unpaidOrdersCount}) —{" "}
                            {formatMoney(pendingBilling.unpaidOrdersAmount)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onGoToPaymentOrders();
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-brand-navy px-2.5 py-1 text-[11px] font-bold text-white hover:bg-brand-navy-dark"
                        >
                          <CreditCard className="h-3.5 w-3.5 text-brand-gold" />
                          Ir a Órdenes a Pagar
                        </button>
                      </div>
                      <div className="max-h-28 space-y-1 overflow-y-auto">
                        {pendingBilling.unpaidOrders.map((ord) => (
                          <div
                            key={ord.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-brand-neutral px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="mr-1.5 font-mono font-bold text-slate-800">
                                {ord.orderNumber}
                              </span>
                              {ord.priority === "urgente" && (
                                <span className="mr-1.5 rounded bg-brand-burgundy px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                                  Urgente
                                </span>
                              )}
                              <span className="font-semibold text-slate-700">{ord.description}</span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className="tabular-clock font-bold text-brand-burgundy">
                                {formatMoney(ord.estimatedAmount)}
                              </span>
                              <button
                                type="button"
                                onClick={() => onPrintOrderA5(ord)}
                                title="Imprimir orden de pago A5"
                                className="rounded border border-brand-navy-border bg-brand-white p-1 text-brand-navy hover:bg-brand-navy-soft"
                              >
                                <Printer className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Confirmación explícita para proceder con saldo pendiente */}
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-brand-burgundy/40 bg-brand-white px-3.5 py-2.5 text-xs font-bold text-brand-burgundy">
                    <input
                      type="checkbox"
                      checked={acknowledgePendingBilling}
                      onChange={(e) => setAcknowledgePendingBilling(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded accent-brand-burgundy"
                    />
                    <span>
                      He verificado y notificado la facturación pendiente (
                      {formatMoney(pendingBilling.totalPendingAmount)}) y autorizo continuar con el
                      alta médica.
                    </span>
                  </label>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    Sin facturación pendiente: estadías al día y sin órdenes de pago impagas.
                  </span>
                </div>
              )}

              {/* Previsualización financiera del alta */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <h4 className="mb-2.5 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  Liquidación Consolidada de Consumos Generados
                </h4>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Estadía (24h)</span>
                    <p className="tabular-clock mt-0.5 text-sm font-extrabold text-slate-900">
                      {formatMoney(billing.stayTotal)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Proced. / Ítems</span>
                    <p className="tabular-clock mt-0.5 text-sm font-extrabold text-slate-900">
                      {formatMoney(billing.procTotal)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
                    <span className="text-[10px] font-bold uppercase text-slate-400">
                      Visitas ({billing.visitsCount})
                    </span>
                    <p className="tabular-clock mt-0.5 text-sm font-extrabold text-slate-900">
                      {formatMoney(billing.visitsTotal)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-cyan-50/70 p-3 ring-1 ring-cyan-200">
                    <span className="text-[10px] font-bold uppercase text-cyan-700">Imagenología</span>
                    <p className="tabular-clock mt-0.5 text-sm font-extrabold text-cyan-950">
                      {formatMoney(billing.imagingTotal)}
                    </p>
                  </div>
                  <div className="col-span-2 rounded-xl border border-emerald-300 bg-emerald-100 p-3 text-emerald-950 sm:col-span-1">
                    <span className="text-[10px] font-bold uppercase text-emerald-700">TOTAL FINAL</span>
                    <p className="tabular-clock mt-0.5 text-base font-black">
                      {formatMoney(billing.grandTotal)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border-2 border-rose-200 bg-rose-50/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-black uppercase tracking-wider text-rose-900">
                    Motivo del Alta Médica (aparecerá en grande en el informe)
                  </label>
                  <span className="text-[11px] font-bold text-slate-500">
                    Estancia acumulada: {totalElapsedStay.formattedLong}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: "En blanco", value: "" },
                    { label: "Alta médica a petición", value: "Alta médica a petición" },
                    { label: "Alta médica", value: "Alta médica" },
                    { label: "Transferencia", value: "Transferencia" },
                  ].map((opt) => {
                    const active = dischargeType.trim() === opt.value;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setDischargeType(opt.value)}
                        className={`rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition ${
                          active
                            ? "border-rose-300 bg-rose-200 text-rose-950"
                            : "border-slate-200 bg-white text-slate-700 hover:border-rose-200 hover:bg-rose-50"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={dischargeType}
                  onChange={(e) => setDischargeType(e.target.value)}
                  placeholder="Déjalo en blanco o escribe / selecciona 'Alta médica a petición'"
                  className="w-full rounded-xl border border-rose-300 bg-white px-3.5 py-2.5 text-base font-black text-slate-900 placeholder:text-xs placeholder:font-medium placeholder:text-slate-400"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    Médico que Autoriza el Alta
                  </label>
                  <input
                    type="text"
                    required
                    value={authorizingDoctor}
                    onChange={(e) => setAuthorizingDoctor(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                  />
                </div>
                <div>
                  <OperatorSelect
                    operators={operators}
                    value={dischargedByUser}
                    onChange={setDischargedByUser}
                    label="Usuario de Alta Médica *"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  Diagnóstico Final de Egreso *
                </label>
                <input
                  type="text"
                  required
                  value={finalDiagnosis}
                  onChange={(e) => setFinalDiagnosis(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  Resumen Clínico / Epicrisis
                </label>
                <textarea
                  rows={3}
                  required
                  value={clinicalSummary}
                  onChange={(e) => setClinicalSummary(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  Indicaciones y Receta Post-Alta
                </label>
                <textarea
                  rows={3}
                  value={postDischargeInstructions}
                  onChange={(e) => setPostDischargeInstructions(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={Boolean(pendingBilling?.hasPendingBilling && !acknowledgePendingBilling)}
                  className="inline-flex items-center gap-2 rounded-xl bg-brand-burgundy px-5 py-3 font-heading text-xs font-bold uppercase text-white shadow-xs transition hover:bg-brand-burgundy-dark disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <FileText className="h-4 w-4 text-brand-gold" />
                  Confirmar Alta y Generar Informe Final
                </button>
              </div>
            </form>
          ) : (
            /* INFORME FINAL DE ALTA MÉDICA Y CONSUMOS (PLANTILLA EXACTA DE LA IMAGEN) */
            <div className="space-y-5">
              {/* Barra de acciones del informe */}
              <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-xs font-extrabold text-emerald-900">
                  Alta médica registrada y cama liberada. Reporte final listo en formato oficial:
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void exportDischargeFinalReportXlsx({
                        admission: activeTarget,
                        roomName,
                        bedCode,
                        vouchers,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-burgundy px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-burgundy-dark"
                  >
                    <Download className="h-4 w-4 text-brand-gold" />
                    Excel Final (.XLSX)
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-navy-dark"
                  >
                    <Printer className="h-4 w-4 text-brand-cyan-border" />
                    Imprimir / PDF
                  </button>
                </div>
              </div>

              {/* Documento oficial idéntico a la hoja INGRESO HOSPITALARIO */}
              <div className="space-y-4">
                <HospitalReportTemplate
                  admission={activeTarget}
                  roomLabel={bedCode && bedCode !== "Egreso" ? `${roomName} (${bedCode})` : roomName}
                  vouchers={vouchers}
                  showDischargeMotive
                />

                {/* Resumen clínico e indicaciones para impresión */}
                {(report.clinicalSummary || report.postDischargeInstructions) && (
                  <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-300 bg-white p-3">
                      <p className="font-extrabold uppercase text-slate-500">Resumen Clínico / Epicrisis</p>
                      <p className="mt-1 leading-relaxed text-slate-800">{report.clinicalSummary}</p>
                    </div>
                    <div className="rounded-xl border border-slate-300 bg-white p-3">
                      <p className="font-extrabold uppercase text-slate-500">Indicaciones Post-Alta</p>
                      <p className="mt-1 whitespace-pre-line leading-relaxed text-slate-800">
                        {report.postDischargeInstructions || "Sin indicaciones adicionales."}
                      </p>
                    </div>
                  </div>
                )}

                {/* Firmas para impresión */}
                <div className="grid grid-cols-2 gap-8 pt-6 text-center text-[11px] text-slate-500">
                  <div className="border-t border-slate-400 pt-2">
                    <p className="font-bold text-slate-800">{report.authorizingDoctor}</p>
                    <p>Firma Médico Autorizante</p>
                  </div>
                  <div className="border-t border-slate-400 pt-2">
                    <p className="font-bold text-slate-800">
                      {activeTarget.billingClientName || activeTarget.emergencyContactName || activeTarget.patientName}
                    </p>
                    <p>Firma Paciente / Cliente / Familiar</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
