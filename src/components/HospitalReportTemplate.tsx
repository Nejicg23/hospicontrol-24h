"use client";

import type { Admission, Voucher } from "@/types/hospital";
import { formatDateDDMMYY, formatMoney, formatTimeOnly, getElapsedStay } from "@/lib/time";

interface HospitalReportTemplateProps {
  admission: Admission;
  roomLabel: string;
  vouchers: Voucher[];
  showDischargeMotive?: boolean;
}

/**
 * Plantilla visual e imprimible compacta "INGRESO HOSPITALARIO":
 * - Encabezado reducido y conciso con toda la información clave en 5 filas densas
 * - Bloque grande "MOTIVO DEL ALTA MÉDICA" cuando es informe de alta
 * - Tabla de 5 columnas: N° COMPROBANTE | DESCRIPCION | VALOR | USUARIO | FECHA
 * - Total alineado bajo VALOR, pensado para caber en 1 sola página al imprimir
 */
export function HospitalReportTemplate({
  admission,
  roomLabel,
  vouchers,
  showDischargeMotive = false,
}: HospitalReportTemplateProps) {
  const report = admission.dischargeReport;
  const activeVouchers = vouchers
    .filter((v) => v.admissionId === admission.id && !v.voided)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const dischargedIso = report?.dischargedAt ?? admission.dischargedAt ?? null;
  const stayEndMs = dischargedIso ? new Date(dischargedIso).getTime() : Date.now();
  const elapsedStay = getElapsedStay(admission.admittedAt, stayEndMs);
  const admissionUser = admission.admittedByUser || activeVouchers[0]?.recordedByName || "";
  const totalAmount = activeVouchers.reduce((sum, v) => sum + v.amount, 0);
  const minBlankRows = Math.max(0, 3 - activeVouchers.length);

  const ingresoResumen = `${formatDateDDMMYY(admission.admittedAt)} ${formatTimeOnly(admission.admittedAt)}${
    admissionUser ? ` · ${admissionUser}` : ""
  }`;
  const altaResumen = dischargedIso
    ? `${formatDateDDMMYY(dischargedIso)} ${formatTimeOnly(dischargedIso)}${
        report?.dischargedByUser ? ` · ${report.dischargedByUser}` : ""
      }`
    : "—";
  const hcCedula = [
    admission.medicalRecordNumber ? `HC: ${admission.medicalRecordNumber}` : null,
    admission.documentId ? `CI: ${admission.documentId}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="overflow-hidden rounded-xl border border-rose-200 bg-white text-slate-800 shadow-xs print:rounded-none print:border-slate-300 print:shadow-none">
      {/* Banner superior pastel compacto */}
      <div className="border-b border-rose-200 bg-[#F3D8E0] px-3 py-1.5 text-center">
        <h4 className="text-xs font-black tracking-widest text-[#6B2D3E] uppercase sm:text-sm">
          INGRESO HOSPITALARIO
        </h4>
      </div>

      {/* Encabezado conciso en 5 filas compactas con toda la información */}
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full border-collapse text-[11px] leading-tight">
          <tbody>
            <tr>
              <td className="w-[17%] border border-slate-400 bg-slate-50 px-2 py-1 font-extrabold uppercase">
                PACIENTE:
              </td>
              <td className="w-[33%] border border-slate-400 px-2 py-1 font-bold">
                {admission.patientName}
              </td>
              <td className="w-[16%] border border-slate-400 bg-slate-50 px-2 py-1 font-extrabold uppercase">
                DIAGNÓSTICO:
              </td>
              <td className="w-[34%] border border-slate-400 px-2 py-1 font-semibold">
                {report?.finalDiagnosis || admission.diagnosis}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-extrabold uppercase">
                CLIENTE:
              </td>
              <td className="border border-slate-400 px-2 py-1 font-semibold">
                {admission.billingClientName || admission.patientName}
              </td>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-extrabold uppercase">
                HABITACIÓN:
              </td>
              <td className="border border-slate-400 px-2 py-1 font-bold">
                {roomLabel}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-extrabold uppercase">
                H.C. / CÉDULA:
              </td>
              <td className="border border-slate-400 px-2 py-1 font-semibold">
                {hcCedula || "—"}
              </td>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-extrabold uppercase">
                INGRESO:
              </td>
              <td className="border border-slate-400 px-2 py-1 font-semibold">
                {ingresoResumen}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-extrabold uppercase">
                MÉD. TRATANTE:
              </td>
              <td className="border border-slate-400 px-2 py-1 font-semibold">
                {admission.attendingDoctor || "—"}
              </td>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-extrabold uppercase">
                ALTA:
              </td>
              <td className="border border-slate-400 px-2 py-1 font-semibold">
                {altaResumen}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-extrabold uppercase">
                MÉD. URGENCIAS:
              </td>
              <td className="border border-slate-400 px-2 py-1 font-semibold">
                {admission.admittingDoctor || "—"}
              </td>
              <td className="border border-slate-400 bg-slate-50 px-2 py-1 font-extrabold uppercase">
                ESTANCIA:
              </td>
              <td className="border border-slate-400 px-2 py-1 font-extrabold text-emerald-800">
                {elapsedStay.formattedLong}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* MOTIVO DEL ALTA MÉDICA EN GRANDE (cuando es informe de alta) */}
      {(showDischargeMotive || admission.status === "discharged") && (
        <div className="border-y-2 border-rose-300 bg-rose-50/90 px-3 py-2 text-center">
          <p className="text-[9px] font-black tracking-[0.2em] text-rose-800/75 uppercase">
            MOTIVO DEL ALTA MÉDICA
          </p>
          {report?.dischargeType?.trim() ? (
            <p className="mt-0.5 text-xl font-black tracking-wide text-rose-950 uppercase sm:text-2xl">
              {report.dischargeType.trim()}
            </p>
          ) : (
            <div className="mx-auto mt-4 mb-1 max-w-md border-b-2 border-dashed border-rose-300" />
          )}
        </div>
      )}

      {/* Tabla de comprobantes (5 columnas: N° COMPROBANTE | DESCRIPCION | VALOR | USUARIO | FECHA) */}
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full border-collapse text-center text-[11px]">
          <thead>
            <tr className="bg-sky-100/80 font-black text-slate-800 uppercase">
              <th className="w-[17%] border border-slate-400 px-2 py-1.5">N° COMPROBANTE</th>
              <th className="w-[40%] border border-slate-400 px-2 py-1.5">DESCRIPCIÓN</th>
              <th className="w-[14%] border border-slate-400 px-2 py-1.5">VALOR</th>
              <th className="w-[16%] border border-slate-400 px-2 py-1.5">USUARIO</th>
              <th className="w-[13%] border border-slate-400 px-2 py-1.5">FECHA</th>
            </tr>
          </thead>
          <tbody>
            {activeVouchers.map((v) => {
              const desc =
                v.doctorName && !v.description.toLowerCase().includes(v.doctorName.toLowerCase())
                  ? `${v.description} — ${v.doctorName}`
                  : v.description;
              return (
                <tr key={v.id} className="hover:bg-slate-50">
                  <td className="border border-slate-400 px-2 py-1 font-mono font-bold">
                    {v.receiptNumber}
                  </td>
                  <td className="border border-slate-400 px-2 py-1 font-semibold uppercase">
                    {v.kind === "imaging" && v.items && v.items.length > 1 ? (
                      <div className="space-y-0.5 text-left">
                        <p className="font-bold text-slate-900">IMAGENOLOGÍA ({v.items.length} CONCEPTOS):</p>
                        {v.items.map((item) => (
                          <p key={item.id} className="text-[10px] font-semibold text-slate-700">
                            • [{item.modality}] {item.quantity > 1 ? `${item.quantity}× ` : ""}
                            {item.name} ({formatMoney(item.subtotal)})
                          </p>
                        ))}
                      </div>
                    ) : (
                      desc
                    )}
                  </td>
                  <td className="tabular-clock border border-slate-400 px-2 py-1 font-bold">
                    {formatMoney(v.amount)}
                  </td>
                  <td className="border border-slate-400 px-2 py-1 font-bold uppercase text-slate-800">
                    {v.recordedByName}
                  </td>
                  <td className="whitespace-nowrap border border-slate-400 px-2 py-1 font-medium">
                    {formatDateDDMMYY(v.createdAt)}
                  </td>
                </tr>
              );
            })}
            {Array.from({ length: minBlankRows }).map((_, i) => (
              <tr key={`blank-${i}`}>
                <td className="h-6 border border-slate-400" />
                <td className="h-6 border border-slate-400" />
                <td className="h-6 border border-slate-400" />
                <td className="h-6 border border-slate-400" />
                <td className="h-6 border border-slate-400" />
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-emerald-100/80 font-black text-emerald-950">
              <td className="border border-slate-400 px-2 py-1.5" />
              <td className="border border-slate-400 px-2 py-1.5 text-right uppercase">TOTAL</td>
              <td className="tabular-clock border border-slate-400 px-2 py-1.5 text-xs font-black">
                {formatMoney(totalAmount)}
              </td>
              <td className="border border-slate-400 px-2 py-1.5" />
              <td className="border border-slate-400 px-2 py-1.5" />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
