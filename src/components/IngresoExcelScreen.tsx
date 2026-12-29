"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ClipboardCheck, Download, FileSpreadsheet, Printer, Table, UserPlus } from "lucide-react";
import type { Admission, Bed, PaymentOrder, Room, Voucher } from "@/types/hospital";
import {
  buildPatientExcelRows,
  exportCsvReport,
  exportHospitalWorkbookXlsx,
  exportSinglePatientSheetXlsx,
} from "@/lib/excel-export";
import { formatDateDDMMYY, formatMoney, getPatientPendingBilling } from "@/lib/time";
import { HospitalReportTemplate } from "@/components/HospitalReportTemplate";

interface IngresoExcelScreenProps {
  admissions: Admission[];
  beds: Bed[];
  rooms: Room[];
  vouchers: Voucher[];
  paymentOrders: PaymentOrder[];
  nowMs: number;
  canAdmitPatient: boolean;
  onOpenAdmissionModal: () => void;
  onSelectAdmission: (admissionId: string) => void;
  onOpenDischargeModal: (admissionId: string) => void;
}

type ExcelViewMode = "resumen" | "detalle" | "individual";

export function IngresoExcelScreen({
  admissions,
  beds,
  rooms,
  vouchers,
  paymentOrders,
  nowMs,
  canAdmitPatient,
  onOpenAdmissionModal,
  onSelectAdmission,
  onOpenDischargeModal,
}: IngresoExcelScreenProps) {
  const [viewMode, setViewMode] = useState<ExcelViewMode>("resumen");
  const [includeDischarged, setIncludeDischarged] = useState(true);
  const [selectedPatientId, setSelectedPatientId] = useState<string>(admissions[0]?.id ?? "");

  const patientRows = useMemo(
    () => buildPatientExcelRows(admissions, beds, rooms, vouchers, nowMs, includeDischarged),
    [admissions, beds, rooms, vouchers, nowMs, includeDischarged]
  );

  const activeVouchers = useMemo(() => vouchers.filter((v) => !v.voided), [vouchers]);

  const pendingByAdmissionId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getPatientPendingBilling<PaymentOrder>>>();
    for (const adm of admissions) {
      if (adm.status !== "active") continue;
      map.set(adm.id, getPatientPendingBilling(adm, paymentOrders, nowMs));
    }
    return map;
  }, [admissions, paymentOrders, nowMs]);

  const effectivePatientId = useMemo(() => {
    if (admissions.some((a) => a.id === selectedPatientId)) return selectedPatientId;
    return admissions[0]?.id ?? "";
  }, [admissions, selectedPatientId]);

  const singlePatientVouchers = useMemo(
    () => activeVouchers.filter((v) => v.admissionId === effectivePatientId),
    [activeVouchers, effectivePatientId]
  );

  const summaryTotals = useMemo(() => {
    return {
      blocks: Number(patientRows.reduce((s, r) => s + r.bloques24h, 0).toFixed(2)),
      estadia: patientRows.reduce((s, r) => s + r.estadiaUsd, 0),
      procedimientos: patientRows.reduce((s, r) => s + r.procedimientosUsd, 0),
      visitas: patientRows.reduce((s, r) => s + r.visitasUsd, 0),
      imagenologia: patientRows.reduce((s, r) => s + r.imagenologiaUsd, 0),
      total: patientRows.reduce((s, r) => s + r.totalUsd, 0),
    };
  }, [patientRows]);

  const detailItemsTotal = useMemo(() => {
    const list = viewMode === "individual" ? singlePatientVouchers : activeVouchers;
    return list.reduce((s, v) => s + v.amount, 0);
  }, [viewMode, singlePatientVouchers, activeVouchers]);

  const selectedAdmission = useMemo(
    () => admissions.find((a) => a.id === effectivePatientId) ?? null,
    [admissions, effectivePatientId]
  );

  const selectedRoomLabel = useMemo(() => {
    if (!selectedAdmission) return "";
    const bed = beds.find((b) => b.id === selectedAdmission.bedId);
    const room = bed ? rooms.find((r) => r.id === bed.roomId) : undefined;
    return room ? `${room.name}${bed ? ` (${bed.code})` : ""}` : "Egresado";
  }, [selectedAdmission, beds, rooms]);

  const handleExportXlsx = () => {
    if (viewMode === "individual") {
      if (!selectedAdmission) return;
      const bed = beds.find((b) => b.id === selectedAdmission.bedId);
      const room = bed ? rooms.find((r) => r.id === bed.roomId) : undefined;
      void exportSinglePatientSheetXlsx({
        admission: selectedAdmission,
        roomName: room?.name ?? "Egresado",
        bedCode: bed?.code ?? "Alta",
        vouchers: singlePatientVouchers,
      });
      return;
    }

    void exportHospitalWorkbookXlsx({
      patientRows,
      vouchers: activeVouchers,
      admissions,
      beds,
      rooms,
      fileNamePrefix: "fundasen-reporte-hospitalizacion-24h",
    });
  };

  return (
    <div className="space-y-5">
      {/* Cabecera institucional */}
      <div className="no-print flex flex-col gap-4 rounded-3xl border border-slate-200 bg-brand-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-brand-navy">
            Desglose, Admisión, Altas Médicas &amp; Resultados Digitales
          </span>
          <h2 className="mt-0.5 font-heading text-lg font-bold text-slate-900 sm:text-xl">
            Ingreso Hospitalario, Altas y Reporte Excel
          </h2>
          <p className="text-xs text-slate-500">
            Admite nuevos pacientes asignando habitación, emite altas médicas con informe oficial y exporta en formato Excel.
          </p>
        </div>

        {canAdmitPatient && (
          <button
            type="button"
            onClick={onOpenAdmissionModal}
            className="inline-flex items-center justify-center gap-2.5 rounded-full bg-brand-burgundy px-6 py-3.5 font-heading text-sm font-bold tracking-wide text-white uppercase shadow-xs transition hover:bg-brand-burgundy-dark active:scale-[0.98]"
          >
            <UserPlus className="h-5 w-5 text-brand-gold" />
            INGRESO HOSPITALARIO
          </button>
        )}
      </div>

      {/* Contenedor Hoja de Cálculo */}
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-brand-white shadow-xs print:overflow-visible print:rounded-none print:border-0 print:shadow-none">
        <div className="no-print flex flex-col gap-3 border-b-2 border-brand-gold bg-brand-navy px-5 py-3.5 text-white sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 text-brand-gold ring-1 ring-white/20">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-heading text-sm font-bold tracking-tight text-white">
                Formato Excel — Reporte Hospitalario Fundasen
              </h3>
              <p className="text-[11px] text-white/80">
                Exportación `.xlsx` consolidada y por paciente con fórmulas automáticas `=SUM()`
              </p>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportXlsx}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-white px-3.5 py-2 text-xs font-bold text-brand-navy shadow-2xs transition hover:bg-brand-gold-soft"
            >
              <Download className="h-4 w-4 text-brand-burgundy" />
              Descargar .XLSX
            </button>
            <button
              type="button"
              onClick={() => exportCsvReport(patientRows)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20"
            >
              <Table className="h-3.5 w-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-cyan px-3 py-2 text-xs font-semibold text-white hover:bg-brand-cyan-dark"
            >
              <Printer className="h-3.5 w-3.5" />
              Imprimir
            </button>
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-brand-neutral px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "resumen" as const, label: "Hoja 1: Consolidado Pacientes" },
              { id: "detalle" as const, label: "Hoja 2: Detalle Comprobantes" },
              { id: "individual" as const, label: "Estado de Cuenta Individual" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  viewMode === tab.id
                    ? "bg-brand-burgundy text-white shadow-xs"
                    : "text-slate-600 hover:bg-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            {viewMode === "resumen" && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-600">
                <input
                  type="checkbox"
                  checked={includeDischarged}
                  onChange={(e) => setIncludeDischarged(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-brand-burgundy"
                />
                Mostrar altas médicas
              </label>
            )}

            {viewMode === "individual" && (
              <div className="flex items-center gap-2">
                <select
                  value={effectivePatientId}
                  onChange={(e) => setSelectedPatientId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-brand-white px-2.5 py-1.5 text-xs font-bold text-slate-800"
                >
                  {admissions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.patientName} ({a.status === "active" ? "Activo" : "Alta"})
                    </option>
                  ))}
                </select>
                {effectivePatientId && (
                  <button
                    type="button"
                    onClick={() => onOpenDischargeModal(effectivePatientId)}
                    className="inline-flex items-center gap-1 rounded-lg bg-brand-burgundy px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-burgundy-dark"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5 text-brand-gold" />
                    Alta / Informe
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="overflow-x-auto print:overflow-visible">
          {viewMode === "resumen" ? (
            <table className="w-full min-w-[940px] border-collapse text-left text-xs">
              <thead>
                <tr className="bg-brand-neutral text-center text-[10px] font-bold text-slate-500">
                  <th className="w-10 border border-slate-200 py-1">#</th>
                  {["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M"].map((col) => (
                    <th key={col} className="border border-slate-200 py-1">
                      {col}
                    </th>
                  ))}
                </tr>
                <tr className="bg-brand-navy-soft font-bold text-brand-navy">
                  <td className="border border-slate-200 bg-brand-neutral text-center text-[10px] font-bold text-slate-500">
                    1
                  </td>
                  <th className="border border-slate-200 px-2.5 py-2.5">Cama</th>
                  <th className="border border-slate-200 px-2.5 py-2.5">Paciente / Cliente</th>
                  <th className="border border-slate-200 px-2.5 py-2.5">Diagnóstico</th>
                  <th className="border border-slate-200 px-2.5 py-2.5">Ingreso</th>
                  <th className="border border-slate-200 px-2.5 py-2.5 text-center">Estancia</th>
                  <th className="border border-slate-200 px-2.5 py-2.5 text-center">Saldo 24h</th>
                  <th className="border border-slate-200 px-2.5 py-2.5 text-center">Días</th>
                  <th className="border border-slate-200 px-2.5 py-2.5 text-right">Estadía ($)</th>
                  <th className="border border-slate-200 px-2.5 py-2.5 text-right">Proced./Ítems ($)</th>
                  <th className="border border-slate-200 px-2.5 py-2.5 text-right">Visitas ($)</th>
                  <th className="border border-slate-200 px-2.5 py-2.5 text-right">Imagenología ($)</th>
                  <th className="border border-slate-200 px-2.5 py-2.5 text-right">Total ($)</th>
                  <th className="no-print border border-slate-200 px-2.5 py-2.5 text-center">Alta / Inf.</th>
                </tr>
              </thead>
              <tbody>
                {patientRows.map((row, idx) => (
                  <tr key={row.admissionId} className="hover:bg-brand-neutral/60">
                    <td className="border border-slate-200 bg-brand-neutral text-center text-[10px] font-bold text-slate-500">
                      {idx + 2}
                    </td>
                    <td className="border border-slate-200 px-2.5 py-2 font-mono font-bold text-brand-navy">
                      {row.cama}
                    </td>
                    <td className="border border-slate-200 px-2.5 py-2 font-bold text-slate-900">
                      <button
                        type="button"
                        onClick={() => onSelectAdmission(row.admissionId)}
                        className="text-left hover:text-brand-navy hover:underline"
                      >
                        {row.paciente}
                      </button>
                      {row.cliente !== row.paciente && (
                        <p className="text-[10px] font-semibold text-brand-gold-dark">
                          Cliente: {row.cliente}
                        </p>
                      )}
                      {row.historiaClinica !== "—" && (
                        <p className="text-[10px] font-medium text-slate-400">
                          HC: {row.historiaClinica}
                        </p>
                      )}
                    </td>
                    <td className="max-w-[200px] truncate border border-slate-200 px-2.5 py-2 text-slate-600">
                      {row.diagnostico}
                    </td>
                    <td className="whitespace-nowrap border border-slate-200 px-2.5 py-2 text-slate-600">
                      {row.ingreso}
                    </td>
                    <td className="tabular-clock whitespace-nowrap border border-slate-200 px-2.5 py-2 text-center font-bold text-slate-700">
                      {row.tiempoEstancia}
                    </td>
                    <td
                      className={`tabular-clock border border-slate-200 px-2.5 py-2 text-center font-bold ${
                        row.estado === "VENCIDO"
                          ? "bg-brand-burgundy-soft text-brand-burgundy"
                          : row.estado === "ALTA"
                            ? "bg-brand-neutral text-slate-500"
                            : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {row.tiempoRestante}
                    </td>
                    <td className="border border-slate-200 px-2.5 py-2 text-center font-semibold text-slate-700">
                      {row.bloques24h}
                    </td>
                    <td className="tabular-clock border border-slate-200 px-2.5 py-2 text-right font-medium text-slate-700">
                      {formatMoney(row.estadiaUsd)}
                    </td>
                    <td className="tabular-clock border border-slate-200 px-2.5 py-2 text-right font-medium text-slate-700">
                      {formatMoney(row.procedimientosUsd)}
                    </td>
                    <td className="tabular-clock border border-slate-200 px-2.5 py-2 text-right font-medium text-brand-navy">
                      {formatMoney(row.visitasUsd)}
                    </td>
                    <td className="tabular-clock border border-slate-200 px-2.5 py-2 text-right font-medium text-brand-cyan-dark">
                      {formatMoney(row.imagenologiaUsd)}
                    </td>
                    <td className="tabular-clock border border-slate-200 bg-brand-neutral/50 px-2.5 py-2 text-right font-bold text-slate-900">
                      {formatMoney(row.totalUsd)}
                    </td>
                    <td className="no-print border border-slate-200 px-2 py-1.5 text-center">
                      {(row.estado === "ALTA" || canAdmitPatient) && (() => {
                        const pb = pendingByAdmissionId.get(row.admissionId);
                        const hasPending = row.estado !== "ALTA" && Boolean(pb?.hasPendingBilling);
                        return (
                          <button
                            type="button"
                            onClick={() => onOpenDischargeModal(row.admissionId)}
                            title={
                              hasPending && pb
                                ? `Facturación pendiente: ${formatMoney(pb.totalPendingAmount)}`
                                : undefined
                            }
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-bold transition ${
                              row.estado === "ALTA"
                                ? "bg-brand-navy text-white hover:bg-brand-navy-dark"
                                : hasPending
                                  ? "border border-brand-gold bg-brand-burgundy text-white hover:bg-brand-burgundy-dark"
                                  : "bg-brand-burgundy text-white hover:bg-brand-burgundy-dark"
                            }`}
                          >
                            {hasPending && (
                              <AlertTriangle className="h-3 w-3 shrink-0 text-brand-gold" />
                            )}
                            <span>{row.estado === "ALTA" ? "Ver Informe" : "Dar Alta"}</span>
                          </button>
                        );
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-brand-gold-soft text-brand-burgundy">
                  <td className="border border-brand-gold-border bg-brand-neutral text-center text-[10px] font-bold text-slate-500">
                    {patientRows.length + 2}
                  </td>
                  <td colSpan={6} className="border border-brand-gold-border px-3 py-2.5 text-right text-xs font-bold tracking-wider uppercase">
                    TOTAL GENERAL
                  </td>
                  <td className="border border-brand-gold-border px-2.5 py-2.5 text-center font-bold">
                    {summaryTotals.blocks}
                  </td>
                  <td className="tabular-clock border border-brand-gold-border px-2.5 py-2.5 text-right font-bold">
                    {formatMoney(summaryTotals.estadia)}
                  </td>
                  <td className="tabular-clock border border-brand-gold-border px-2.5 py-2.5 text-right font-bold">
                    {formatMoney(summaryTotals.procedimientos)}
                  </td>
                  <td className="tabular-clock border border-brand-gold-border px-2.5 py-2.5 text-right font-bold">
                    {formatMoney(summaryTotals.visitas)}
                  </td>
                  <td className="tabular-clock border border-brand-gold-border px-2.5 py-2.5 text-right font-bold">
                    {formatMoney(summaryTotals.imagenologia)}
                  </td>
                  <td className="tabular-clock border-2 border-brand-gold bg-brand-burgundy px-3 py-2.5 text-right text-sm font-bold text-white">
                    {formatMoney(summaryTotals.total)}
                  </td>
                  <td className="no-print border border-brand-gold-border" />
                </tr>
              </tfoot>
            </table>
          ) : viewMode === "individual" && selectedAdmission ? (
            <div className="p-5 print:p-0">
              <HospitalReportTemplate
                admission={selectedAdmission}
                roomLabel={selectedRoomLabel}
                vouchers={singlePatientVouchers}
                showDischargeMotive={selectedAdmission.status === "discharged"}
              />
            </div>
          ) : (
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="bg-brand-neutral text-center text-[10px] font-bold text-slate-500">
                  <th className="w-10 border border-slate-200 py-1">#</th>
                  {["A", "B", "C", "D", "E", "F"].map((col) => (
                    <th key={col} className="border border-slate-200 py-1">
                      {col}
                    </th>
                  ))}
                </tr>
                <tr className="bg-brand-navy-soft font-bold text-brand-navy">
                  <td className="border border-slate-200 bg-brand-neutral text-center text-[10px] font-bold text-slate-500">
                    1
                  </td>
                  <th className="border border-slate-200 px-2.5 py-2.5">N° Comprobante</th>
                  <th className="border border-slate-200 px-2.5 py-2.5">Paciente</th>
                  <th className="border border-slate-200 px-2.5 py-2.5">Descripción</th>
                  <th className="border border-slate-200 px-2.5 py-2.5 text-right">Valor ($)</th>
                  <th className="border border-slate-200 px-2.5 py-2.5">Usuario</th>
                  <th className="border border-slate-200 px-2.5 py-2.5 text-center">Fecha</th>
                </tr>
              </thead>
              <tbody>
                {activeVouchers.map((v, idx) => (
                  <tr key={v.id} className="hover:bg-brand-neutral/60">
                    <td className="border border-slate-200 bg-brand-neutral text-center text-[10px] font-bold text-slate-500">
                      {idx + 2}
                    </td>
                    <td className="border border-slate-200 px-2.5 py-2 font-mono font-bold text-slate-900">
                      {v.receiptNumber}
                    </td>
                    <td className="border border-slate-200 px-2.5 py-2 font-bold text-slate-900">
                      {v.patientName}
                    </td>
                    <td className="border border-slate-200 px-2.5 py-2 uppercase text-slate-700">
                      {v.description}
                      {v.doctorName ? ` — ${v.doctorName}` : ""}
                    </td>
                    <td className="tabular-clock border border-slate-200 bg-brand-neutral/50 px-2.5 py-2 text-right font-bold text-slate-900">
                      {formatMoney(v.amount)}
                    </td>
                    <td className="whitespace-nowrap border border-slate-200 px-2.5 py-2 font-bold uppercase text-slate-700">
                      {v.recordedByName}
                    </td>
                    <td className="whitespace-nowrap border border-slate-200 px-2.5 py-2 text-center text-slate-600">
                      {formatDateDDMMYY(v.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-brand-gold-soft text-brand-burgundy">
                  <td className="border border-brand-gold-border bg-brand-neutral text-center text-[10px] font-bold text-slate-500">
                    {activeVouchers.length + 2}
                  </td>
                  <td colSpan={3} className="border border-brand-gold-border px-3 py-2.5 text-right text-xs font-bold tracking-wider uppercase">
                    TOTAL
                  </td>
                  <td className="tabular-clock border-2 border-brand-gold bg-brand-burgundy px-3 py-2.5 text-right text-sm font-bold text-white">
                    {formatMoney(detailItemsTotal)}
                  </td>
                  <td colSpan={2} className="border border-brand-gold-border" />
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
