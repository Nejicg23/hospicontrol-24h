"use client";

import { useMemo, useState } from "react";
import { ClipboardCheck, Download, FileSpreadsheet, Printer, Table, UserPlus } from "lucide-react";
import type { Admission, Bed, Room, Voucher } from "@/types/hospital";
import {
  buildPatientExcelRows,
  exportCsvReport,
  exportHospitalWorkbookXlsx,
  exportSinglePatientSheetXlsx,
} from "@/lib/excel-export";
import { formatDateDDMMYY, formatMoney } from "@/lib/time";
import { HospitalReportTemplate } from "@/components/HospitalReportTemplate";

interface IngresoExcelScreenProps {
  admissions: Admission[];
  beds: Bed[];
  rooms: Room[];
  vouchers: Voucher[];
  nowMs: number;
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
  nowMs,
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
      fileNamePrefix: "reporte-hospitalizacion-24h",
    });
  };

  return (
    <div className="space-y-5">
      {/* Cabecera fiel a la 3ra división del croquis: "Desglose" + píldora roja "INGRESO HOSPITALARIO" */}
      <div className="no-print flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="text-xs font-extrabold uppercase tracking-widest text-slate-400">
            Desglose, Admisión &amp; Altas Médicas
          </span>
          <h2 className="mt-0.5 text-lg font-black text-slate-900 sm:text-xl">
            Ingreso Hospitalario, Altas y Reporte Excel
          </h2>
          <p className="text-xs text-slate-500">
            Admite nuevos pacientes asignando habitación, emite altas médicas con informe final y exporta a `.xlsx`.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAdmissionModal}
          className="inline-flex items-center justify-center gap-2.5 rounded-full border-2 border-rose-300 bg-rose-200/90 px-6 py-3.5 text-sm font-black tracking-wide text-rose-950 uppercase shadow-xs transition hover:bg-rose-200 active:scale-[0.98]"
        >
          <UserPlus className="h-5 w-5 text-rose-800" />
          INGRESO HOSPITALARIO
        </button>
      </div>

      {/* Contenedor estilo Hoja de Cálculo ("Formato Excel.") */}
      <div className="overflow-hidden rounded-3xl border border-emerald-200 bg-white shadow-sm print:overflow-visible print:rounded-none print:border-0 print:shadow-none">
        <div className="no-print flex flex-col gap-3 border-b border-emerald-200 bg-gradient-to-r from-emerald-100 via-teal-50 to-sky-100 px-4 py-3 text-emerald-950 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/80 text-emerald-700 ring-1 ring-emerald-200">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-black tracking-tight text-emerald-950">Formato Excel — Reporte Hospitalario</h3>
              <p className="text-[11px] text-emerald-800/80">
                Exportación `.xlsx` con hojas Resumen + Comprobantes (Estadía, Procedimientos/Ítems y Visitas) con fórmulas `=SUM()`
              </p>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportXlsx}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-extrabold text-emerald-900 shadow-2xs transition hover:bg-emerald-50"
            >
              <Download className="h-4 w-4 text-emerald-700" />
              Descargar .XLSX
            </button>
            <button
              type="button"
              onClick={() => exportCsvReport(patientRows)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-100/80 px-3 py-2 text-xs font-bold text-teal-900 hover:bg-teal-100"
            >
              <Table className="h-3.5 w-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-100/80 px-3 py-2 text-xs font-bold text-sky-900 hover:bg-sky-100"
            >
              <Printer className="h-3.5 w-3.5" />
              Imprimir
            </button>
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-100 px-4 py-2.5">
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
                className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                  viewMode === tab.id
                    ? "bg-white text-emerald-800 shadow-xs ring-1 ring-emerald-600/30"
                    : "text-slate-600 hover:bg-white/60"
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
                  className="h-3.5 w-3.5 rounded accent-emerald-600"
                />
                Mostrar altas médicas
              </label>
            )}

            {viewMode === "individual" && (
              <div className="flex items-center gap-2">
                <select
                  value={effectivePatientId}
                  onChange={(e) => setSelectedPatientId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800"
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
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-200 px-2.5 py-1.5 text-xs font-extrabold text-rose-950 hover:bg-rose-300/80"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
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
                <tr className="bg-slate-200/80 text-center text-[10px] font-bold text-slate-500">
                  <th className="w-10 border border-slate-300 py-1">#</th>
                  {["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M"].map((col) => (
                    <th key={col} className="border border-slate-300 py-1">
                      {col}
                    </th>
                  ))}
                </tr>
                <tr className="bg-emerald-50 font-extrabold text-emerald-950">
                  <td className="border border-slate-300 bg-slate-200/70 text-center text-[10px] font-bold text-slate-500">
                    1
                  </td>
                  <th className="border border-slate-300 px-2.5 py-2">Cama</th>
                  <th className="border border-slate-300 px-2.5 py-2">Paciente / Cliente</th>
                  <th className="border border-slate-300 px-2.5 py-2">Diagnóstico</th>
                  <th className="border border-slate-300 px-2.5 py-2">Ingreso</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-center">Estancia</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-center">Saldo 24h</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-center">Días</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right">Estadía ($)</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right">Proced./Ítems ($)</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right">Visitas ($)</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right">Imagenología ($)</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right">Total ($)</th>
                  <th className="no-print border border-slate-300 px-2.5 py-2 text-center">Alta / Inf.</th>
                </tr>
              </thead>
              <tbody>
                {patientRows.map((row, idx) => (
                  <tr key={row.admissionId} className="hover:bg-emerald-50/40">
                    <td className="border border-slate-300 bg-slate-100 text-center text-[10px] font-bold text-slate-500">
                      {idx + 2}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 font-mono font-bold text-slate-900">
                      {row.cama}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 font-bold text-slate-900">
                      <button
                        type="button"
                        onClick={() => onSelectAdmission(row.admissionId)}
                        className="text-left hover:text-blue-700 hover:underline"
                      >
                        {row.paciente}
                      </button>
                      {row.cliente !== row.paciente && (
                        <p className="text-[10px] font-semibold text-amber-800">
                          Cliente: {row.cliente}
                        </p>
                      )}
                      {row.historiaClinica !== "—" && (
                        <p className="text-[10px] font-medium text-slate-400">
                          HC: {row.historiaClinica}
                        </p>
                      )}
                    </td>
                    <td className="max-w-[200px] truncate border border-slate-300 px-2.5 py-2 text-slate-600">
                      {row.diagnostico}
                    </td>
                    <td className="whitespace-nowrap border border-slate-300 px-2.5 py-2 text-slate-600">
                      {row.ingreso}
                    </td>
                    <td className="tabular-clock whitespace-nowrap border border-slate-300 px-2.5 py-2 text-center font-bold text-slate-700">
                      {row.tiempoEstancia}
                    </td>
                    <td
                      className={`tabular-clock border border-slate-300 px-2.5 py-2 text-center font-extrabold ${
                        row.estado === "VENCIDO"
                          ? "bg-rose-50 text-rose-700"
                          : row.estado === "ALTA"
                            ? "bg-slate-100 text-slate-500"
                            : "bg-emerald-50/60 text-emerald-700"
                      }`}
                    >
                      {row.tiempoRestante}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-center font-semibold text-slate-700">
                      {row.bloques24h}
                    </td>
                    <td className="tabular-clock border border-slate-300 px-2.5 py-2 text-right font-medium text-slate-700">
                      {formatMoney(row.estadiaUsd)}
                    </td>
                    <td className="tabular-clock border border-slate-300 px-2.5 py-2 text-right font-medium text-slate-700">
                      {formatMoney(row.procedimientosUsd)}
                    </td>
                    <td className="tabular-clock border border-slate-300 px-2.5 py-2 text-right font-medium text-indigo-800">
                      {formatMoney(row.visitasUsd)}
                    </td>
                    <td className="tabular-clock border border-slate-300 px-2.5 py-2 text-right font-medium text-cyan-800">
                      {formatMoney(row.imagenologiaUsd)}
                    </td>
                    <td className="tabular-clock border border-slate-300 bg-slate-50/80 px-2.5 py-2 text-right font-extrabold text-slate-900">
                      {formatMoney(row.totalUsd)}
                    </td>
                    <td className="no-print border border-slate-300 px-2 py-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => onOpenDischargeModal(row.admissionId)}
                        className={`rounded-lg px-2 py-1 text-[10px] font-extrabold ${
                          row.estado === "ALTA"
                            ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                            : "bg-rose-100 text-rose-700 hover:bg-rose-200"
                        }`}
                      >
                        {row.estado === "ALTA" ? "Ver Informe" : "Dar Alta"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-emerald-100 text-emerald-950">
                  <td className="border border-emerald-200 bg-slate-100 text-center text-[10px] font-bold text-slate-500">
                    {patientRows.length + 2}
                  </td>
                  <td colSpan={6} className="border border-emerald-200 px-3 py-2.5 text-right text-xs font-black tracking-wider uppercase">
                    TOTAL GENERAL
                  </td>
                  <td className="border border-emerald-200 px-2.5 py-2.5 text-center font-extrabold">
                    {summaryTotals.blocks}
                  </td>
                  <td className="tabular-clock border border-emerald-200 px-2.5 py-2.5 text-right font-extrabold">
                    {formatMoney(summaryTotals.estadia)}
                  </td>
                  <td className="tabular-clock border border-emerald-200 px-2.5 py-2.5 text-right font-extrabold">
                    {formatMoney(summaryTotals.procedimientos)}
                  </td>
                  <td className="tabular-clock border border-emerald-200 px-2.5 py-2.5 text-right font-extrabold">
                    {formatMoney(summaryTotals.visitas)}
                  </td>
                  <td className="tabular-clock border border-emerald-200 px-2.5 py-2.5 text-right font-extrabold">
                    {formatMoney(summaryTotals.imagenologia)}
                  </td>
                  <td className="tabular-clock border-2 border-emerald-300 bg-emerald-200/80 px-3 py-2.5 text-right text-sm font-black text-emerald-950">
                    {formatMoney(summaryTotals.total)}
                  </td>
                  <td className="no-print border border-emerald-200" />
                </tr>
              </tfoot>
            </table>
          ) : viewMode === "individual" && selectedAdmission ? (
            <div className="p-4 print:p-0">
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
                <tr className="bg-slate-200/80 text-center text-[10px] font-bold text-slate-500">
                  <th className="w-10 border border-slate-300 py-1">#</th>
                  {["A", "B", "C", "D", "E", "F"].map((col) => (
                    <th key={col} className="border border-slate-300 py-1">
                      {col}
                    </th>
                  ))}
                </tr>
                <tr className="bg-emerald-50 font-extrabold text-emerald-950">
                  <td className="border border-slate-300 bg-slate-200/70 text-center text-[10px] font-bold text-slate-500">
                    1
                  </td>
                  <th className="border border-slate-300 px-2.5 py-2">N° Comprobante</th>
                  <th className="border border-slate-300 px-2.5 py-2">Paciente</th>
                  <th className="border border-slate-300 px-2.5 py-2">Descripción</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right">Valor ($)</th>
                  <th className="border border-slate-300 px-2.5 py-2">Usuario</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-center">Fecha</th>
                </tr>
              </thead>
              <tbody>
                {activeVouchers.map((v, idx) => (
                  <tr key={v.id} className="hover:bg-emerald-50/40">
                    <td className="border border-slate-300 bg-slate-100 text-center text-[10px] font-bold text-slate-500">
                      {idx + 2}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 font-mono font-bold text-slate-900">
                      {v.receiptNumber}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 font-bold text-slate-900">
                      {v.patientName}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 uppercase text-slate-700">
                      {v.description}
                      {v.doctorName ? ` — ${v.doctorName}` : ""}
                    </td>
                    <td className="tabular-clock border border-slate-300 bg-slate-50/80 px-2.5 py-2 text-right font-extrabold text-slate-900">
                      {formatMoney(v.amount)}
                    </td>
                    <td className="whitespace-nowrap border border-slate-300 px-2.5 py-2 font-bold uppercase text-slate-700">
                      {v.recordedByName}
                    </td>
                    <td className="whitespace-nowrap border border-slate-300 px-2.5 py-2 text-center text-slate-600">
                      {formatDateDDMMYY(v.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-emerald-100 text-emerald-950">
                  <td className="border border-emerald-200 bg-slate-100 text-center text-[10px] font-bold text-slate-500">
                    {activeVouchers.length + 2}
                  </td>
                  <td colSpan={3} className="border border-emerald-200 px-3 py-2.5 text-right text-xs font-black tracking-wider uppercase">
                    TOTAL
                  </td>
                  <td className="tabular-clock border-2 border-emerald-300 bg-emerald-200/80 px-3 py-2.5 text-right text-sm font-black text-emerald-950">
                    {formatMoney(detailItemsTotal)}
                  </td>
                  <td colSpan={2} className="border border-emerald-200" />
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
