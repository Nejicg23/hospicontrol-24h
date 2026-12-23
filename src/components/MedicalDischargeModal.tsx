"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ClipboardCheck,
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
  Room,
  Voucher,
} from "@/types/hospital";
import { formatMoney, getElapsedStay } from "@/lib/time";
import { exportDischargeFinalReportXlsx } from "@/lib/excel-export";
import { HospitalReportTemplate } from "@/components/HospitalReportTemplate";
import { OperatorSelect } from "@/components/OperatorSelect";

interface MedicalDischargeModalProps {
  admission: Admission | null;
  beds: Bed[];
  rooms: Room[];
  vouchers: Voucher[];
  operators: Operator[];
  defaultUser?: string;
  onClose: () => void;
  onConfirmDischarge: (input: DischargeInput) => Admission | null;
}

export function MedicalDischargeModal({
  admission,
  beds,
  rooms,
  vouchers,
  operators,
  defaultUser = "",
  onClose,
  onConfirmDischarge,
}: MedicalDischargeModalProps) {
  const [dischargedAdmission, setDischargedAdmission] = useState<Admission | null>(null);
  const [dischargeType, setDischargeType] = useState<DischargeType>("");
  const [finalDiagnosis, setFinalDiagnosis] = useState("");
  const [clinicalSummary, setClinicalSummary] = useState("");
  const [postDischargeInstructions, setPostDischargeInstructions] = useState("");
  const [authorizingDoctor, setAuthorizingDoctor] = useState("");
  const [dischargedByUser, setDischargedByUser] = useState("");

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
    }
  }, [admission, defaultUser]);

  const activeTarget = dischargedAdmission ?? admission;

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
        {/* Encabezado pastel */}
        <div
          className={`no-print flex items-center justify-between border-b px-5 py-4 ${
            report
              ? "border-emerald-200 bg-gradient-to-r from-emerald-100 to-teal-100 text-emerald-950"
              : "border-rose-200 bg-gradient-to-r from-rose-100 via-pink-50 to-amber-50 text-rose-950"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {report ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-700" />
            ) : (
              <ClipboardCheck className="h-5 w-5 text-rose-700" />
            )}
            <div>
              <h3 className="text-base font-black">
                {report
                  ? `Informe Final de Alta Médica · ${report.reportNumber}`
                  : "Generar Alta Médica e Informe Final de Consumos"}
              </h3>
              <p className="text-[11px] opacity-80">
                {activeTarget.patientName} · {roomName} ({bedCode})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 opacity-75 hover:bg-white/70"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto p-5 print:overflow-visible print:p-0 sm:p-6 lg:p-7">
          {!report ? (
            <form onSubmit={handleSubmitDischarge} className="space-y-4">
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
                  className="inline-flex items-center gap-2 rounded-2xl border-2 border-rose-300 bg-rose-200 px-5 py-2.5 text-xs font-black uppercase text-rose-950 shadow-xs hover:bg-rose-300/80"
                >
                  <FileText className="h-4 w-4 text-rose-800" />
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
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-200 px-3.5 py-2 text-xs font-extrabold text-emerald-950 hover:bg-emerald-300/80"
                  >
                    <Download className="h-4 w-4" />
                    Excel Final (.XLSX)
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-100 px-3.5 py-2 text-xs font-extrabold text-indigo-950 hover:bg-indigo-200/80"
                  >
                    <Printer className="h-4 w-4" />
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
