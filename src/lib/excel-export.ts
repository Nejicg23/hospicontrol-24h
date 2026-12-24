import type ExcelJS from "exceljs";
import type {
  Admission,
  Bed,
  DeviceBooking,
  Room,
  VaccineAssignment,
  Voucher,
} from "@/types/hospital";
import {
  formatDateDDMMYY,
  formatDateTimeShort,
  formatTimeHMS,
  getElapsedStay,
  getRemainingTime,
} from "@/lib/time";

export interface PatientExcelRow {
  admissionId: string;
  cama: string;
  habitacion: string;
  paciente: string;
  cliente: string;
  cedula: string;
  historiaClinica: string;
  diagnostico: string;
  medico: string;
  ingreso: string;
  tiempoEstancia: string;
  tiempoRestante: string;
  bloques24h: number;
  estadiaUsd: number;
  procedimientosUsd: number;
  visitasUsd: number;
  imagenologiaUsd: number;
  totalUsd: number;
  estado: string;
}

export function buildPatientExcelRows(
  admissions: Admission[],
  beds: Bed[],
  rooms: Room[],
  vouchers: Voucher[],
  nowMs: number,
  includeDischarged = false
): PatientExcelRow[] {
  const bedMap = new Map(beds.map((b) => [b.id, b]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  const filtered = includeDischarged
    ? admissions
    : admissions.filter((a) => a.status === "active");

  return filtered.map((adm) => {
    const bed = adm.bedId ? bedMap.get(adm.bedId) : undefined;
    const room = bed ? roomMap.get(bed.roomId) : undefined;
    const activeVouchers = vouchers.filter((v) => v.admissionId === adm.id && !v.voided);

    const estadiaUsd = activeVouchers
      .filter((v) => v.kind === "stay" || v.kind === "mixed")
      .reduce((acc, v) => acc + v.amount, 0);
    const procedimientosUsd = activeVouchers
      .filter((v) => v.kind === "consumption")
      .reduce((acc, v) => acc + v.amount, 0);
    const visitasUsd = activeVouchers
      .filter((v) => v.kind === "visit")
      .reduce((acc, v) => acc + v.amount, 0);
    const imagenologiaUsd = activeVouchers
      .filter((v) => v.kind === "imaging")
      .reduce((acc, v) => acc + v.amount, 0);
    const totalUsd = Number((estadiaUsd + procedimientosUsd + visitasUsd + imagenologiaUsd).toFixed(2));
    const rem = getRemainingTime(adm.paidUntil, nowMs);
    const stayEndMs =
      adm.status === "discharged" && adm.dischargedAt
        ? new Date(adm.dischargedAt).getTime()
        : nowMs;
    const elapsed = getElapsedStay(adm.admittedAt, stayEndMs);

    return {
      admissionId: adm.id,
      cama: bed?.code ?? "Alta",
      habitacion: room?.name ?? "Egresado",
      paciente: adm.patientName,
      cliente: adm.billingClientName || adm.patientName,
      cedula: adm.documentId || "—",
      historiaClinica: adm.medicalRecordNumber || "—",
      diagnostico: adm.dischargeReport?.finalDiagnosis || adm.diagnosis,
      medico: adm.attendingDoctor,
      ingreso: formatDateTimeShort(adm.admittedAt),
      tiempoEstancia: elapsed.formatted,
      tiempoRestante: adm.status === "active" ? rem.formatted : "Egresado",
      bloques24h: adm.stayBlocksPaid,
      estadiaUsd: Number(estadiaUsd.toFixed(2)),
      procedimientosUsd: Number(procedimientosUsd.toFixed(2)),
      visitasUsd: Number(visitasUsd.toFixed(2)),
      imagenologiaUsd: Number(imagenologiaUsd.toFixed(2)),
      totalUsd,
      estado: adm.status === "active" ? (rem.isOverdue ? "VENCIDO" : "AL DÍA") : "ALTA",
    };
  });
}

function sanitizeSheetName(name: string, usedNames: Set<string>): string {
  const base = name
    .toUpperCase()
    .replaceAll(/[\\/?*[\]:]/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim()
    .slice(0, 31) || "PACIENTE";
  if (!usedNames.has(base)) {
    usedNames.add(base);
    return base;
  }
  let idx = 2;
  while (idx < 100) {
    const suffix = ` ${idx}`;
    const candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
    idx += 1;
  }
  return `PACIENTE_${Date.now().toString().slice(-4)}`;
}

async function downloadWorkbook(wb: ExcelJS.Workbook, fileName: string) {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FF475569" } },
  left: { style: "thin", color: { argb: "FF475569" } },
  bottom: { style: "thin", color: { argb: "FF475569" } },
  right: { style: "thin", color: { argb: "FF475569" } },
};

// Paleta institucional Fundasen (Borgoña #6B1D1D, Dorado #C9A236, Azul Marino Clínico #0C468D)
const PASTEL_ROSE_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF6B1D1D" },
};

const HEADER_PASTEL_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFEEF4FB" },
};

const SOFT_ROSE_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFFCF8EB" },
};

/**
 * Construye una hoja individual de paciente con el formato exacto de la plantilla
 * INGRESO HOSPITALARIO (banner vino, cabecera de datos en 2 bloques y tabla de
 * 5 columnas: N° COMPROBANTE | DESCRIPCION | VALOR | USUARIO | FECHA).
 */
function addPatientReportWorksheet(params: {
  wb: ExcelJS.Workbook;
  sheetName: string;
  admission: Admission;
  roomLabel: string;
  vouchers: Voucher[];
  includeDischargeMotive?: boolean;
}) {
  const { wb, sheetName, admission, roomLabel, vouchers, includeDischargeMotive = false } = params;
  const ws = wb.addWorksheet(sheetName);
  const report = admission.dischargeReport;
  const activeVouchers = vouchers
    .filter((v) => v.admissionId === admission.id && !v.voided)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const dischargedIso = report?.dischargedAt ?? admission.dischargedAt ?? null;
  const stayEndMs = dischargedIso ? new Date(dischargedIso).getTime() : Date.now();
  const elapsedStay = getElapsedStay(admission.admittedAt, stayEndMs);
  const admissionUser =
    admission.admittedByUser || activeVouchers[0]?.recordedByName || "";

  ws.columns = [
    { width: 24 }, // A: N° COMPROBANTE / etiquetas izq
    { width: 38 }, // B: DESCRIPCION / valores izq
    { width: 24 }, // C: VALOR / etiquetas der
    { width: 18 }, // D: USUARIO / valores der
    { width: 14 }, // E: FECHA
  ];

  // Fila 1: Banner institucional Fundasen (A1:E1)
  ws.mergeCells("A1:E1");
  const titleCell = ws.getCell("A1");
  titleCell.value = "FUNDASEN — INGRESO HOSPITALARIO";
  titleCell.fill = PASTEL_ROSE_FILL;
  titleCell.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FFFFFFFF" } };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 24;

  const ingresoResumen = `${formatDateDDMMYY(admission.admittedAt)} ${formatTimeHMS(admission.admittedAt).slice(0, 5)}${
    admissionUser ? ` · ${admissionUser}` : ""
  }`;
  const altaResumen = dischargedIso
    ? `${formatDateDDMMYY(dischargedIso)} ${formatTimeHMS(dischargedIso).slice(0, 5)}${
        report?.dischargedByUser ? ` · ${report.dischargedByUser}` : ""
      }`
    : "";
  const hcCedula = [
    admission.medicalRecordNumber ? `HC: ${admission.medicalRecordNumber}` : null,
    admission.documentId ? `CI: ${admission.documentId}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  // Filas 2..6: Encabezado compacto con toda la información concisa
  const metaRows: Array<[string, string, string, string]> = [
    [
      "PACIENTE:",
      admission.patientName,
      "DIAGNOSTICO:",
      report?.finalDiagnosis || admission.diagnosis,
    ],
    [
      "CLIENTE:",
      admission.billingClientName || admission.patientName,
      "HABITACION:",
      roomLabel,
    ],
    [
      "H.C. / CEDULA:",
      hcCedula,
      "INGRESO:",
      ingresoResumen,
    ],
    [
      "MED. TRATANTE:",
      admission.attendingDoctor || "",
      "ALTA:",
      altaResumen,
    ],
    [
      "MED. URGENCIAS:",
      admission.admittingDoctor || "",
      "ESTANCIA:",
      elapsedStay.formattedLong,
    ],
  ];

  metaRows.forEach(([lLabel, lVal, rLabel, rVal], idx) => {
    const r = idx + 2;
    ws.mergeCells(`D${r}:E${r}`);
    const cA = ws.getCell(`A${r}`);
    const cB = ws.getCell(`B${r}`);
    const cC = ws.getCell(`C${r}`);
    const cD = ws.getCell(`D${r}`);
    const cE = ws.getCell(`E${r}`);

    cA.value = lLabel;
    cB.value = lVal;
    cC.value = rLabel;
    cD.value = rVal;

    cA.font = { name: "Calibri", size: 9, bold: true };
    cB.font = { name: "Calibri", size: 9 };
    cC.font = { name: "Calibri", size: 9, bold: true };
    cD.font = { name: "Calibri", size: 9 };

    [cA, cB, cC, cD, cE].forEach((cell) => {
      cell.border = THIN_BORDER;
      cell.alignment = { vertical: "middle", horizontal: "left" };
    });
    ws.getRow(r).height = 16;
  });

  // Fila opcional de MOTIVO DEL ALTA MÉDICA EN GRANDE (en reportes de alta o si ya egresó)
  let currentRow = 7;
  if (includeDischargeMotive || admission.status === "discharged") {
    const motiveText = report?.dischargeType?.trim()
      ? report.dischargeType.trim().toUpperCase()
      : "";
    ws.mergeCells(`A${currentRow}:E${currentRow}`);
    const mCell = ws.getCell(`A${currentRow}`);
    mCell.value = motiveText ? `MOTIVO DEL ALTA MÉDICA: ${motiveText}` : "MOTIVO DEL ALTA MÉDICA: ";
    mCell.fill = SOFT_ROSE_FILL;
    mCell.font = {
      name: "Calibri",
      size: 14,
      bold: true,
      color: { argb: "FF3B1C24" },
    };
    mCell.alignment = { horizontal: "center", vertical: "middle" };
    for (const col of ["A", "B", "C", "D", "E"]) {
      ws.getCell(`${col}${currentRow}`).border = {
        top: { style: "medium", color: { argb: "FF3B1C24" } },
        bottom: { style: "medium", color: { argb: "FF3B1C24" } },
        left: { style: "thin", color: { argb: "FF3B1C24" } },
        right: { style: "thin", color: { argb: "FF3B1C24" } },
      };
    }
    ws.getRow(currentRow).height = 30;
    currentRow += 1;
  }

  // Fila separadora en blanco
  ws.getRow(currentRow).height = 10;
  currentRow += 1;

  // Cabecera de tabla de comprobantes (5 columnas exactas de la imagen)
  const headerRowNum = currentRow;
  const headers = ["N° COMPROBANTE", "DESCRIPCION", "VALOR", "USUARIO", "FECHA"];
  headers.forEach((title, idx) => {
    const cell = ws.getRow(headerRowNum).getCell(idx + 1);
    cell.value = title;
    cell.fill = HEADER_PASTEL_FILL;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF1E293B" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = THIN_BORDER;
  });
  ws.getRow(headerRowNum).height = 22;

  const firstDataRow = headerRowNum + 1;
  const totalSlots = Math.max(activeVouchers.length + 3, 10);

  for (let i = 0; i < totalSlots; i++) {
    const r = firstDataRow + i;
    const v = activeVouchers[i];
    const row = ws.getRow(r);
    row.height = 19;

    const descText = v
      ? v.doctorName && !v.description.toLowerCase().includes(v.doctorName.toLowerCase())
        ? `${v.description} — ${v.doctorName}`.toUpperCase()
        : v.description.toUpperCase()
      : "";

    const c1 = row.getCell(1);
    const c2 = row.getCell(2);
    const c3 = row.getCell(3);
    const c4 = row.getCell(4);
    const c5 = row.getCell(5);

    c1.value = v ? v.receiptNumber : "";
    c2.value = descText;
    c3.value = v ? Number(v.amount.toFixed(2)) : null;
    c4.value = v ? v.recordedByName.toUpperCase() : "";
    c5.value = v ? formatDateDDMMYY(v.createdAt) : "";

    c3.numFmt = '"$"#,##0.00';

    [c1, c2, c3, c4, c5].forEach((cell) => {
      cell.font = { name: "Calibri", size: 10 };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.border = THIN_BORDER;
    });
  }

  const lastDataRow = firstDataRow + totalSlots - 1;
  const totalRowNum = lastDataRow + 1;
  const sumAmount = Number(
    activeVouchers.reduce((acc, v) => acc + v.amount, 0).toFixed(2)
  );

  const totalRow = ws.getRow(totalRowNum);
  totalRow.height = 24;
  totalRow.getCell(1).value = "";
  totalRow.getCell(2).value = "TOTAL";
  totalRow.getCell(2).alignment = { horizontal: "right", vertical: "middle" };
  totalRow.getCell(2).font = { name: "Calibri", size: 11, bold: true };
  totalRow.getCell(3).value = {
    formula: `SUM(C${firstDataRow}:C${lastDataRow})`,
    result: sumAmount,
  };
  totalRow.getCell(3).numFmt = '"$"#,##0.00';
  totalRow.getCell(3).alignment = { horizontal: "center", vertical: "middle" };
  totalRow.getCell(3).font = { name: "Calibri", size: 11, bold: true };
  totalRow.getCell(4).value = "";
  totalRow.getCell(5).value = "";

  for (let col = 1; col <= 5; col++) {
    const cell = totalRow.getCell(col);
    cell.fill = HEADER_PASTEL_FILL;
    cell.border = THIN_BORDER;
  }

  // Configuración de impresión en exactamente 1 página
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 1,
  };
}

/** Exporta un solo paciente con la plantilla exacta INGRESO HOSPITALARIO (como en la imagen) */
export async function exportSinglePatientSheetXlsx(params: {
  admission: Admission;
  roomName: string;
  bedCode: string;
  vouchers: Voucher[];
  fileNamePrefix?: string;
}) {
  const ExcelJSModule = (await import("exceljs")).default;
  const wb = new ExcelJSModule.Workbook();
  const used = new Set<string>();
  const sheetName = sanitizeSheetName(params.admission.patientName, used);
  const roomLabel =
    params.bedCode && params.bedCode !== "Alta"
      ? `${params.roomName} (${params.bedCode})`
      : params.roomName;

  addPatientReportWorksheet({
    wb,
    sheetName,
    admission: params.admission,
    roomLabel,
    vouchers: params.vouchers,
    includeDischargeMotive: params.admission.status === "discharged",
  });

  const slug = params.admission.patientName.toLowerCase().replaceAll(/\s+/g, "-");
  const prefix = params.fileNamePrefix ?? `ingreso-hospitalario-${slug}`;
  await downloadWorkbook(wb, `${prefix}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/** Exporta el Informe Final de Alta Médica con la plantilla exacta de la imagen */
export async function exportDischargeFinalReportXlsx(params: {
  admission: Admission;
  roomName: string;
  bedCode: string;
  vouchers: Voucher[];
}) {
  const ExcelJSModule = (await import("exceljs")).default;
  const wb = new ExcelJSModule.Workbook();
  const used = new Set<string>();
  const sheetName = sanitizeSheetName(params.admission.patientName, used);
  const roomLabel =
    params.bedCode && params.bedCode !== "Egreso"
      ? `${params.roomName} (${params.bedCode})`
      : params.roomName;

  addPatientReportWorksheet({
    wb,
    sheetName,
    admission: params.admission,
    roomLabel,
    vouchers: params.vouchers,
    includeDischargeMotive: true,
  });

  const slug = params.admission.patientName.toLowerCase().replaceAll(/\s+/g, "-");
  await downloadWorkbook(wb, `alta-medica-${slug}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/** Exporta el libro completo: Consolidado + Detalle Comprobantes + 1 pestaña por cada paciente */
export async function exportHospitalWorkbookXlsx(params: {
  patientRows: PatientExcelRow[];
  vouchers: Voucher[];
  admissions?: Admission[];
  beds?: Bed[];
  rooms?: Room[];
  fileNamePrefix?: string;
}) {
  const {
    patientRows,
    vouchers,
    admissions = [],
    beds = [],
    rooms = [],
    fileNamePrefix = "reporte-hospitalizacion-24h",
  } = params;

  const ExcelJSModule = (await import("exceljs")).default;
  const wb = new ExcelJSModule.Workbook();
  const usedNames = new Set<string>();

  // Hoja 1: Consolidado de Pacientes
  const wsPatients = wb.addWorksheet("Resumen_Pacientes");
  usedNames.add("RESUMEN_PACIENTES");

  const pHeaders = [
    "Cama",
    "Habitación",
    "Paciente",
    "Cliente (Factura)",
    "Cédula",
    "# Historia Clínica",
    "Diagnóstico",
    "Médico Tratante",
    "Fecha Ingreso",
    "Tiempo Estancia",
    "Saldo 24h",
    "Días Pagados",
    "Estadía ($)",
    "Procedimientos / Ítems ($)",
    "Visitas Médicas ($)",
    "Imagenología ($)",
    "TOTAL ($)",
    "Estado",
  ];
  wsPatients.addRow(pHeaders);
  const pHeaderRow = wsPatients.getRow(1);
  pHeaderRow.height = 24;
  pHeaderRow.eachCell((cell) => {
    cell.fill = PASTEL_ROSE_FILL;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = THIN_BORDER;
  });

  patientRows.forEach((r) => {
    const row = wsPatients.addRow([
      r.cama,
      r.habitacion,
      r.paciente,
      r.cliente,
      r.cedula,
      r.historiaClinica,
      r.diagnostico,
      r.medico,
      r.ingreso,
      r.tiempoEstancia,
      r.tiempoRestante,
      r.bloques24h,
      r.estadiaUsd,
      r.procedimientosUsd,
      r.visitasUsd,
      r.imagenologiaUsd,
      r.totalUsd,
      r.estado,
    ]);
    row.eachCell((cell, colNumber) => {
      cell.font = { name: "Calibri", size: 10 };
      cell.border = THIN_BORDER;
      if (colNumber >= 13 && colNumber <= 17) {
        cell.numFmt = '"$"#,##0.00';
      }
    });
  });

  const lastDataRow = patientRows.length + 1;
  const sumEstadia = Number(patientRows.reduce((s, r) => s + r.estadiaUsd, 0).toFixed(2));
  const sumProc = Number(patientRows.reduce((s, r) => s + r.procedimientosUsd, 0).toFixed(2));
  const sumVisitas = Number(patientRows.reduce((s, r) => s + r.visitasUsd, 0).toFixed(2));
  const sumImg = Number(patientRows.reduce((s, r) => s + r.imagenologiaUsd, 0).toFixed(2));
  const sumTotal = Number(patientRows.reduce((s, r) => s + r.totalUsd, 0).toFixed(2));
  const sumBlocks = Number(patientRows.reduce((s, r) => s + r.bloques24h, 0).toFixed(2));

  const pTotalRow = wsPatients.addRow([
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "TOTAL GENERAL",
    sumBlocks,
    patientRows.length > 0 ? { formula: `SUM(M2:M${lastDataRow})`, result: sumEstadia } : 0,
    patientRows.length > 0 ? { formula: `SUM(N2:N${lastDataRow})`, result: sumProc } : 0,
    patientRows.length > 0 ? { formula: `SUM(O2:O${lastDataRow})`, result: sumVisitas } : 0,
    patientRows.length > 0 ? { formula: `SUM(P2:P${lastDataRow})`, result: sumImg } : 0,
    patientRows.length > 0 ? { formula: `SUM(Q2:Q${lastDataRow})`, result: sumTotal } : 0,
    "",
  ]);
  pTotalRow.eachCell((cell, colNumber) => {
    cell.fill = HEADER_PASTEL_FILL;
    cell.font = { name: "Calibri", size: 10, bold: true };
    cell.border = THIN_BORDER;
    if (colNumber >= 13 && colNumber <= 17) {
      cell.numFmt = '"$"#,##0.00';
    }
  });
  wsPatients.columns = [
    { width: 10 },
    { width: 16 },
    { width: 24 },
    { width: 24 },
    { width: 14 },
    { width: 16 },
    { width: 30 },
    { width: 22 },
    { width: 16 },
    { width: 14 },
    { width: 12 },
    { width: 12 },
    { width: 14 },
    { width: 22 },
    { width: 18 },
    { width: 16 },
    { width: 14 },
    { width: 11 },
  ];

  // Hoja 2: Detalle de Comprobantes (con columna USUARIO visible en cada ingreso)
  const wsVouchers = wb.addWorksheet("Detalle_Comprobantes");
  usedNames.add("DETALLE_COMPROBANTES");
  const activeVouchers = vouchers
    .filter((v) => !v.voided)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  wsVouchers.addRow([
    "N° COMPROBANTE",
    "PACIENTE",
    "DESCRIPCION",
    "VALOR",
    "USUARIO",
    "FECHA",
  ]);
  const vHead = wsVouchers.getRow(1);
  vHead.height = 24;
  vHead.eachCell((cell) => {
    cell.fill = PASTEL_ROSE_FILL;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = THIN_BORDER;
  });

  activeVouchers.forEach((v) => {
    const desc =
      v.doctorName && !v.description.toLowerCase().includes(v.doctorName.toLowerCase())
        ? `${v.description} — ${v.doctorName}`.toUpperCase()
        : v.description.toUpperCase();
    const row = wsVouchers.addRow([
      v.receiptNumber,
      v.patientName,
      desc,
      Number(v.amount.toFixed(2)),
      v.recordedByName.toUpperCase(),
      formatDateDDMMYY(v.createdAt),
    ]);
    row.eachCell((cell, colNumber) => {
      cell.font = { name: "Calibri", size: 10 };
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: "center", vertical: "middle" };
      if (colNumber === 4) cell.numFmt = '"$"#,##0.00';
    });
  });

  const vLastRow = activeVouchers.length + 1;
  const vSum = Number(activeVouchers.reduce((s, v) => s + v.amount, 0).toFixed(2));
  const vTotal = wsVouchers.addRow([
    "",
    "",
    "TOTAL",
    activeVouchers.length > 0 ? { formula: `SUM(D2:D${vLastRow})`, result: vSum } : 0,
    "",
    "",
  ]);
  vTotal.eachCell((cell, colNumber) => {
    cell.fill = HEADER_PASTEL_FILL;
    cell.font = { name: "Calibri", size: 10, bold: true };
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: "center", vertical: "middle" };
    if (colNumber === 4) cell.numFmt = '"$"#,##0.00';
  });
  wsVouchers.columns = [
    { width: 18 },
    { width: 26 },
    { width: 40 },
    { width: 16 },
    { width: 18 },
    { width: 14 },
  ];

  // Pestañas individuales por paciente (igual que las pestañas inferiores de la imagen)
  const bedMap = new Map(beds.map((b) => [b.id, b]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const includedIds = new Set(patientRows.map((r) => r.admissionId));
  const targetAdmissions = admissions.filter((a) => includedIds.has(a.id));

  for (const adm of targetAdmissions) {
    const bed = adm.bedId ? bedMap.get(adm.bedId) : undefined;
    const room = bed ? roomMap.get(bed.roomId) : undefined;
    const roomLabel = room ? `${room.name}${bed ? ` (${bed.code})` : ""}` : "Egresado";
    const sheetName = sanitizeSheetName(adm.patientName, usedNames);
    addPatientReportWorksheet({
      wb,
      sheetName,
      admission: adm,
      roomLabel,
      vouchers,
      includeDischargeMotive: adm.status === "discharged",
    });
  }

  await downloadWorkbook(wb, `${fileNamePrefix}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportCsvReport(patientRows: PatientExcelRow[], fileNamePrefix = "reporte-hospitalizacion-24h") {
  const headers = [
    "Cama",
    "Habitación",
    "Paciente",
    "Cliente (Factura)",
    "Cédula",
    "# Historia Clínica",
    "Diagnóstico",
    "Médico",
    "Ingreso",
    "Tiempo Estancia",
    "Saldo 24h",
    "Días Pagados",
    "Estadía ($)",
    "Procedimientos / Ítems ($)",
    "Visitas Médicas ($)",
    "Imagenología ($)",
    "TOTAL ($)",
    "Estado",
  ];
  const escapeCsv = (val: string | number) => `"${String(val).replaceAll('"', '""')}"`;
  const lines = [
    headers.map(escapeCsv).join(","),
    ...patientRows.map((r) =>
      [
        r.cama,
        r.habitacion,
        r.paciente,
        r.cliente,
        r.cedula,
        r.historiaClinica,
        r.diagnostico,
        r.medico,
        r.ingreso,
        r.tiempoEstancia,
        r.tiempoRestante,
        r.bloques24h,
        r.estadiaUsd.toFixed(2),
        r.procedimientosUsd.toFixed(2),
        r.visitasUsd.toFixed(2),
        r.imagenologiaUsd.toFixed(2),
        r.totalUsd.toFixed(2),
        r.estado,
      ]
        .map(escapeCsv)
        .join(",")
    ),
    [
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "TOTAL",
      patientRows.reduce((s, r) => s + r.bloques24h, 0).toFixed(2),
      patientRows.reduce((s, r) => s + r.estadiaUsd, 0).toFixed(2),
      patientRows.reduce((s, r) => s + r.procedimientosUsd, 0).toFixed(2),
      patientRows.reduce((s, r) => s + r.visitasUsd, 0).toFixed(2),
      patientRows.reduce((s, r) => s + r.imagenologiaUsd, 0).toFixed(2),
      patientRows.reduce((s, r) => s + r.totalUsd, 0).toFixed(2),
      "",
    ]
      .map(escapeCsv)
      .join(","),
  ];

  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileNamePrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Exporta agenda contable de Holter / MAPA en Excel con fórmula =SUM() */
export async function exportDeviceBookingsXlsx(bookings: DeviceBooking[]) {
  const ExcelJSModule = (await import("exceljs")).default;
  const wb = new ExcelJSModule.Workbook();
  const ws = wb.addWorksheet("Agenda_Holter_MAPA");

  const valid = bookings.filter((b) => b.status !== "cancelado");
  ws.addRow([
    "FECHA CITA",
    "HORA",
    "DEVOLUCIÓN",
    "EQUIPO",
    "TIPO",
    "PACIENTE",
    "CÉDULA",
    "TELÉFONO",
    "N° COMPROBANTE",
    "VALOR ($)",
    "ESTADO",
    "USUARIO",
  ]);
  const head = ws.getRow(1);
  head.height = 24;
  head.eachCell((cell) => {
    cell.fill = PASTEL_ROSE_FILL;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = THIN_BORDER;
  });

  valid.forEach((b) => {
    const row = ws.addRow([
      b.scheduledDate,
      b.scheduledTime,
      b.returnDate,
      b.deviceCode,
      b.deviceType === "holter" ? "HOLTER" : "MAPA",
      b.patientName,
      b.documentId || "—",
      b.phone || "—",
      b.receiptNumber,
      Number(b.amount.toFixed(2)),
      b.status.toUpperCase(),
      b.recordedByName.toUpperCase(),
    ]);
    row.eachCell((cell, col) => {
      cell.font = { name: "Calibri", size: 10 };
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: col === 6 ? "left" : "center", vertical: "middle" };
      if (col === 10) cell.numFmt = '"$"#,##0.00';
    });
  });

  const lastRow = valid.length + 1;
  const sumVal = Number(valid.reduce((s, b) => s + b.amount, 0).toFixed(2));
  const totalRow = ws.addRow([
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "TOTAL",
    valid.length > 0 ? { formula: `SUM(J2:J${lastRow})`, result: sumVal } : 0,
    "",
    "",
  ]);
  totalRow.eachCell((cell, col) => {
    cell.fill = HEADER_PASTEL_FILL;
    cell.font = { name: "Calibri", size: 10, bold: true };
    cell.border = THIN_BORDER;
    if (col === 10) cell.numFmt = '"$"#,##0.00';
  });

  ws.columns = [
    { width: 13 },
    { width: 9 },
    { width: 13 },
    { width: 14 },
    { width: 10 },
    { width: 26 },
    { width: 14 },
    { width: 14 },
    { width: 16 },
    { width: 14 },
    { width: 13 },
    { width: 14 },
  ];
  await downloadWorkbook(wb, `agenda-holter-mapa-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/** Exporta registro contable y de dosis de Vacunas en Excel con fórmula =SUM() */
export async function exportVaccineAssignmentsXlsx(assignments: VaccineAssignment[]) {
  const ExcelJSModule = (await import("exceljs")).default;
  const wb = new ExcelJSModule.Workbook();
  const ws = wb.addWorksheet("Registro_Vacunas");

  const valid = assignments.filter((a) => a.status !== "cancelada");
  ws.addRow([
    "FECHA ATENCIÓN",
    "HORA",
    "PACIENTE",
    "CÉDULA",
    "TELÉFONO",
    "VACUNA",
    "DOSIS",
    "PRÓXIMA DOSIS",
    "LOTE",
    "N° COMPROBANTE",
    "VALOR ($)",
    "ESTADO",
    "USUARIO",
  ]);
  const head = ws.getRow(1);
  head.height = 24;
  head.eachCell((cell) => {
    cell.fill = PASTEL_ROSE_FILL;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = THIN_BORDER;
  });

  valid.forEach((a) => {
    const row = ws.addRow([
      a.scheduledDate,
      a.scheduledTime,
      a.patientName,
      a.documentId || "—",
      a.phone || "—",
      a.vaccineName,
      `${a.doseNumber}/${a.totalDoses}`,
      a.nextDoseDate || "—",
      a.lotNumber || "—",
      a.receiptNumber,
      Number(a.amount.toFixed(2)),
      a.status.toUpperCase(),
      a.recordedByName.toUpperCase(),
    ]);
    row.eachCell((cell, col) => {
      cell.font = { name: "Calibri", size: 10 };
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: col === 3 || col === 6 ? "left" : "center", vertical: "middle" };
      if (col === 11) cell.numFmt = '"$"#,##0.00';
    });
  });

  const lastRow = valid.length + 1;
  const sumVal = Number(valid.reduce((s, a) => s + a.amount, 0).toFixed(2));
  const totalRow = ws.addRow([
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "TOTAL",
    valid.length > 0 ? { formula: `SUM(K2:K${lastRow})`, result: sumVal } : 0,
    "",
    "",
  ]);
  totalRow.eachCell((cell, col) => {
    cell.fill = HEADER_PASTEL_FILL;
    cell.font = { name: "Calibri", size: 10, bold: true };
    cell.border = THIN_BORDER;
    if (col === 11) cell.numFmt = '"$"#,##0.00';
  });

  ws.columns = [
    { width: 15 },
    { width: 9 },
    { width: 26 },
    { width: 14 },
    { width: 14 },
    { width: 24 },
    { width: 10 },
    { width: 14 },
    { width: 12 },
    { width: 16 },
    { width: 14 },
    { width: 13 },
    { width: 14 },
  ];

  // Hoja 2: Pacientes Próximos a Vacunarse (citas agendadas + próximas dosis pendientes)
  const wsNext = wb.addWorksheet("Proximos_a_Vacunarse");
  wsNext.addRow([
    "FECHA PROGRAMADA",
    "PACIENTE",
    "CÉDULA",
    "TELÉFONO",
    "VACUNA",
    "DOSIS",
    "TIPO REGISTRO",
    "COMPROBANTE",
  ]);
  const nHead = wsNext.getRow(1);
  nHead.height = 24;
  nHead.eachCell((cell) => {
    cell.fill = PASTEL_ROSE_FILL;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = THIN_BORDER;
  });

  const existingDoseKeys = new Set(
    valid.map(
      (a) => `${a.patientName.trim().toUpperCase()}|${a.vaccineName.trim().toUpperCase()}|${a.doseNumber}`
    )
  );
  const upcomingRows: Array<string[]> = [];
  for (const a of valid) {
    if (a.status === "agendada") {
      upcomingRows.push([
        a.scheduledDate,
        a.patientName,
        a.documentId || "—",
        a.phone || "—",
        a.vaccineName,
        `${a.doseNumber}/${a.totalDoses}`,
        "AGENDADA (FACTURADA)",
        a.receiptNumber,
      ]);
    }
    if (a.nextDoseDate && a.doseNumber < a.totalDoses) {
      const nextNum = a.doseNumber + 1;
      const key = `${a.patientName.trim().toUpperCase()}|${a.vaccineName.trim().toUpperCase()}|${nextNum}`;
      if (!existingDoseKeys.has(key)) {
        upcomingRows.push([
          a.nextDoseDate,
          a.patientName,
          a.documentId || "—",
          a.phone || "—",
          a.vaccineName,
          `${nextNum}/${a.totalDoses}`,
          "PRÓXIMA DOSIS (PENDIENTE)",
          "—",
        ]);
      }
    }
  }
  upcomingRows.sort((a, b) => a[0].localeCompare(b[0]));
  upcomingRows.forEach((vals) => {
    const row = wsNext.addRow(vals);
    row.eachCell((cell, col) => {
      cell.font = { name: "Calibri", size: 10 };
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: col === 2 || col === 5 ? "left" : "center", vertical: "middle" };
    });
  });
  wsNext.columns = [
    { width: 18 },
    { width: 26 },
    { width: 14 },
    { width: 14 },
    { width: 24 },
    { width: 10 },
    { width: 24 },
    { width: 16 },
  ];

  await downloadWorkbook(wb, `registro-vacunas-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
