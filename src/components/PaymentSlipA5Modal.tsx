"use client";

import { Printer, Receipt, X } from "lucide-react";
import { formatDateDDMMYY, formatMoney, formatTimeOnly } from "@/lib/time";

export interface PaymentSlipA5Line {
  concept: string;
  detail?: string;
  quantity?: number;
  amount: number;
}

export interface PaymentSlipA5Data {
  mode: "orden" | "comprobante";
  documentNumber: string;
  patientName: string;
  billingClientName: string;
  documentId?: string;
  medicalRecordNumber?: string;
  roomLabel?: string;
  doctorName?: string;
  stayPeriodSummary?: string;
  lines: PaymentSlipA5Line[];
  totalAmount: number;
  receiptNumber?: string;
  recordedByName?: string;
  issuedAtIso: string;
  notes?: string;
}

interface PaymentSlipA5ModalProps {
  data: PaymentSlipA5Data | null;
  onClose: () => void;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildA5PrintHtml(data: PaymentSlipA5Data): string {
  const isPaid = data.mode === "comprobante";
  const title = isPaid ? "COMPROBANTE DE PAGO" : "ORDEN DE PAGO — CAJA";
  const dateStr = `${formatDateDDMMYY(data.issuedAtIso)} ${formatTimeOnly(data.issuedAtIso)}`;

  const rowsHtml = data.lines
    .map(
      (line) => `
      <tr>
        <td style="text-align:left;padding:5px 7px;border:1px solid #94a3b8;">
          <div style="font-weight:700;color:#0f172a;font-size:10.5px;">${escapeHtml(line.concept)}</div>
          ${line.detail ? `<div style="font-size:9px;color:#475569;margin-top:1px;">${escapeHtml(line.detail)}</div>` : ""}
        </td>
        <td style="text-align:center;padding:5px 6px;border:1px solid #94a3b8;font-weight:700;font-size:10.5px;width:44px;">
          ${line.quantity ?? 1}
        </td>
        <td style="text-align:right;padding:5px 7px;border:1px solid #94a3b8;font-weight:700;font-size:10.5px;width:78px;white-space:nowrap;">
          ${escapeHtml(formatMoney(line.amount))}
        </td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)} — ${escapeHtml(data.patientName)}</title>
  <style>
    @page { size: A5 portrait; margin: 7mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      background: #ffffff;
      color: #1f2937;
      font-family: "Open Sans", "Segoe UI", Arial, sans-serif;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .sheet {
      width: 100%;
      border: 1.5px solid #6B1D1D;
      border-radius: 6px;
      overflow: hidden;
    }
    .header {
      background: #6B1D1D;
      color: #ffffff;
      border-bottom: 3px solid #C9A236;
      padding: 8px 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .brand { font-size: 13px; font-weight: 800; letter-spacing: 0.04em; }
    .subbrand { font-size: 8.5px; color: #FCF8EB; margin-top: 1px; }
    .doc-box { text-align: right; }
    .doc-title { font-size: 11px; font-weight: 800; letter-spacing: 0.06em; color: #FCF8EB; }
    .doc-num { font-size: 12px; font-weight: 800; font-family: monospace; margin-top: 1px; }
    .body { padding: 10px 12px; }
    .meta-table { width: 100%; border-collapse: collapse; margin-bottom: 9px; font-size: 10px; }
    .meta-table td { border: 1px solid #cbd5e1; padding: 4px 6px; }
    .meta-lbl { background: #f5f5f5; font-weight: 700; color: #0C468D; width: 22%; text-transform: uppercase; font-size: 9px; }
    .items-table { width: 100%; border-collapse: collapse; }
    .items-table th {
      background: #0C468D;
      color: #ffffff;
      font-size: 9.5px;
      text-transform: uppercase;
      padding: 5px 7px;
      border: 1px solid #0C468D;
    }
    .total-bar {
      margin-top: 8px;
      background: #FCF8EB;
      border: 1.5px solid #C9A236;
      border-radius: 5px;
      padding: 7px 10px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .total-lbl { font-size: 10.5px; font-weight: 800; color: #6B1D1D; text-transform: uppercase; }
    .total-val { font-size: 15px; font-weight: 900; color: #6B1D1D; font-variant-numeric: tabular-nums; }
    .check-box {
      margin-top: 9px;
      border: 1px dashed #0C468D;
      background: #EEF4FB;
      border-radius: 5px;
      padding: 7px 10px;
      font-size: 9.5px;
    }
    .check-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-top: 5px;
    }
    .sig-row {
      margin-top: 22px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      text-align: center;
      font-size: 9px;
      color: #475569;
    }
    .sig-line { border-top: 1px solid #64748b; padding-top: 3px; }
    .footer {
      border-top: 1px solid #e2e8f0;
      background: #f5f5f5;
      padding: 5px 12px;
      display: flex;
      justify-content: space-between;
      font-size: 8.5px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="brand">FUNDASEN</div>
        <div class="subbrand">Centros Médicos · Hospital del Día</div>
      </div>
      <div class="doc-box">
        <div class="doc-title">${escapeHtml(title)}</div>
        <div class="doc-num">${escapeHtml(data.documentNumber)}</div>
      </div>
    </div>

    <div class="body">
      <table class="meta-table">
        <tr>
          <td class="meta-lbl">Paciente</td>
          <td colspan="3" style="font-weight:700;">${escapeHtml(data.patientName)}</td>
        </tr>
        <tr>
          <td class="meta-lbl">Facturar a</td>
          <td colspan="3" style="font-weight:700;">${escapeHtml(data.billingClientName || data.patientName)}</td>
        </tr>
        <tr>
          <td class="meta-lbl">Cédula</td>
          <td>${escapeHtml(data.documentId || "—")}</td>
          <td class="meta-lbl">H. Clínica</td>
          <td>${escapeHtml(data.medicalRecordNumber || "—")}</td>
        </tr>
        <tr>
          <td class="meta-lbl">Habitación</td>
          <td style="font-weight:700;">${escapeHtml(data.roomLabel || "Ambulatorio")}</td>
          <td class="meta-lbl">Fecha / Hora</td>
          <td>${escapeHtml(dateStr)}</td>
        </tr>
        ${
          data.doctorName || data.stayPeriodSummary
            ? `<tr>
                <td class="meta-lbl">${data.stayPeriodSummary ? "Período" : "Médico"}</td>
                <td colspan="3">${escapeHtml(data.stayPeriodSummary || data.doctorName || "")}</td>
              </tr>`
            : ""
        }
      </table>

      <table class="items-table">
        <thead>
          <tr>
            <th style="text-align:left;">Concepto / Detalle para Pago</th>
            <th style="text-align:center;">Cant.</th>
            <th style="text-align:right;">Valor</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>

      <div class="total-bar">
        <span class="total-lbl">${isPaid ? "Total Pagado" : "Total a Pagar en Caja"}</span>
        <span class="total-val">${escapeHtml(formatMoney(data.totalAmount))}</span>
      </div>

      ${
        data.notes
          ? `<div style="margin-top:6px;font-size:9px;color:#475569;"><strong>Observación:</strong> ${escapeHtml(data.notes)}</div>`
          : ""
      }

      <div class="check-box">
        <div style="font-weight:800;color:#0C468D;text-transform:uppercase;font-size:9px;">
          ${isPaid ? "Datos de Comprobación de Pago" : "Para Validación en Caja (Comprobación de Pago)"}
        </div>
        ${
          isPaid
            ? `<div class="check-grid">
                <div><strong>N° Comprobante:</strong> ${escapeHtml(data.receiptNumber || data.documentNumber)}</div>
                <div><strong>Valor Confirmado:</strong> ${escapeHtml(formatMoney(data.totalAmount))}</div>
                <div><strong>Registrado por:</strong> ${escapeHtml(data.recordedByName || "CAJA")}</div>
                <div><strong>Estado:</strong> PAGADO</div>
              </div>`
            : `<div class="check-grid">
                <div><strong>N° Comprobante Caja:</strong> ______________________</div>
                <div><strong>Valor Cobrado ($):</strong> ________________________</div>
              </div>`
        }
      </div>

      <div class="sig-row">
        <div class="sig-line">Recibido / Responsable de Pago</div>
        <div class="sig-line">Firma / Sello Caja · ${escapeHtml(data.recordedByName || "Fundasen")}</div>
      </div>
    </div>

    <div class="footer">
      <span style="font-weight:700;color:#6B1D1D;">TU SALUD NOS IMPORTA</span>
      <span>Formato A5 · ${escapeHtml(dateStr)}</span>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Vista previa e impresión exacta en formato A5 (148mm × 210mm)
 * mediante iframe aislado con @page { size: A5 portrait } para no afectar
 * la impresión A4 del reporte final ni generar hojas duplicadas.
 */
export function PaymentSlipA5Modal({ data, onClose }: PaymentSlipA5ModalProps) {
  if (!data) return null;

  const isPaid = data.mode === "comprobante";

  const handlePrintA5 = () => {
    const html = buildA5PrintHtml(data);
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    }, 150);
  };

  return (
    <div className="no-print fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/45 p-3 backdrop-blur-xs sm:p-5">
      <div className="flex max-h-[94vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-brand-white shadow-2xl">
        <div className="flex items-center justify-between border-b-2 border-brand-gold bg-brand-navy px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <Receipt className="h-5 w-5 text-brand-gold" />
            <div>
              <h3 className="font-heading text-sm font-bold">
                Vista Previa de Impresión — Formato A5 (148 × 210 mm)
              </h3>
              <p className="text-[11px] text-white/80">
                {isPaid ? "Comprobante de pago" : "Orden con datos para el pago en Caja"}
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

        {/* Vista previa fiel a hoja A5 */}
        <div className="flex-1 overflow-y-auto bg-brand-neutral p-4 sm:p-6">
          <div className="mx-auto max-w-[460px] overflow-hidden rounded-xl border-2 border-brand-burgundy bg-brand-white shadow-md">
            <div className="flex items-center justify-between border-b-2 border-brand-gold bg-brand-burgundy px-4 py-2.5 text-white">
              <div>
                <p className="font-heading text-sm font-bold tracking-wide">FUNDASEN</p>
                <p className="text-[10px] text-brand-gold-soft">Centros Médicos · Hospital del Día</p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-brand-gold-soft">
                  {isPaid ? "Comprobante de Pago" : "Orden de Pago"}
                </p>
                <p className="font-mono text-xs font-bold">{data.documentNumber}</p>
              </div>
            </div>

            <div className="space-y-3 p-4 text-xs">
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-brand-neutral/60 p-2.5 text-[11px]">
                <div className="col-span-2">
                  <span className="font-bold uppercase text-brand-navy">Paciente: </span>
                  <span className="font-bold text-slate-900">{data.patientName}</span>
                </div>
                <div className="col-span-2">
                  <span className="font-bold uppercase text-brand-navy">Facturar a: </span>
                  <span className="font-semibold text-slate-800">
                    {data.billingClientName || data.patientName}
                  </span>
                </div>
                <div>
                  <span className="font-bold uppercase text-slate-500">Cédula: </span>
                  <span>{data.documentId || "—"}</span>
                </div>
                <div>
                  <span className="font-bold uppercase text-slate-500">H.C.: </span>
                  <span>{data.medicalRecordNumber || "—"}</span>
                </div>
                <div>
                  <span className="font-bold uppercase text-slate-500">Habitación: </span>
                  <span className="font-semibold">{data.roomLabel || "Ambulatorio"}</span>
                </div>
                <div>
                  <span className="font-bold uppercase text-slate-500">Fecha: </span>
                  <span>
                    {formatDateDDMMYY(data.issuedAtIso)} {formatTimeOnly(data.issuedAtIso)}
                  </span>
                </div>
              </div>

              <div className="overflow-hidden rounded-lg border border-slate-300">
                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-brand-navy text-white uppercase">
                      <th className="px-2.5 py-1.5 text-left">Concepto</th>
                      <th className="px-2 py-1.5 text-center">Cant.</th>
                      <th className="px-2.5 py-1.5 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.lines.map((line, i) => (
                      <tr key={i}>
                        <td className="px-2.5 py-1.5">
                          <p className="font-bold text-slate-900">{line.concept}</p>
                          {line.detail && (
                            <p className="text-[10px] text-slate-500">{line.detail}</p>
                          )}
                        </td>
                        <td className="px-2 py-1.5 text-center font-bold">{line.quantity ?? 1}</td>
                        <td className="tabular-clock whitespace-nowrap px-2.5 py-1.5 text-right font-bold">
                          {formatMoney(line.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-brand-gold bg-brand-gold-soft px-3.5 py-2.5">
                <span className="text-xs font-bold uppercase text-brand-burgundy">
                  {isPaid ? "Total Pagado" : "Total a Pagar"}
                </span>
                <span className="tabular-clock font-heading text-base font-bold text-brand-burgundy">
                  {formatMoney(data.totalAmount)}
                </span>
              </div>

              <div className="rounded-xl border border-dashed border-brand-navy bg-brand-navy-soft px-3 py-2 text-[11px]">
                <p className="text-[10px] font-bold uppercase text-brand-navy">
                  {isPaid ? "Comprobación de Pago" : "Datos para Validación en Caja"}
                </p>
                {isPaid ? (
                  <p className="mt-1 font-semibold text-slate-800">
                    N° Comprobante: <strong>{data.receiptNumber || data.documentNumber}</strong> ·
                    Valor: <strong>{formatMoney(data.totalAmount)}</strong> · Usuario:{" "}
                    <strong>{data.recordedByName || "CAJA"}</strong>
                  </p>
                ) : (
                  <p className="mt-1 text-slate-600">
                    N° Comprobante: __________________ · Valor ($): ____________
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 bg-brand-neutral px-4 py-1.5 text-[10px] text-slate-500">
              <span className="font-accent text-brand-burgundy">TU SALUD NOS IMPORTA</span>
              <span>Hoja A5 (148 × 210 mm)</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-brand-white px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-brand-neutral"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={handlePrintA5}
            className="inline-flex items-center gap-2 rounded-xl bg-brand-burgundy px-5 py-2.5 font-heading text-xs font-bold uppercase text-white shadow-xs transition hover:bg-brand-burgundy-dark"
          >
            <Printer className="h-4 w-4 text-brand-gold" />
            Imprimir A5
          </button>
        </div>
      </div>
    </div>
  );
}
