export const STAY_BLOCK_HOURS = 24;
export const HALF_STAY_HOURS = 12;
export const HOUR_MS = 60 * 60 * 1000;
export const STAY_BLOCK_MS = STAY_BLOCK_HOURS * HOUR_MS;
export const WARNING_THRESHOLD_MS = 2 * HOUR_MS; // < 2h muestra aviso

export type StayUrgency = "overdue" | "warning" | "ok";

export interface RemainingTimeInfo {
  diffMs: number;
  isOverdue: boolean;
  urgency: StayUrgency;
  days: number;
  hours: number;
  minutes: number;
  /** Formato en días, horas y minutos: "0d 06h 50m", "1d 04h 15m", "-0d 01h 30m" */
  formatted: string;
  /** Porcentaje restante del ciclo de 24 horas (0..100) */
  cyclePercent: number;
}

export function getRemainingTime(paidUntilIso: string, nowMs: number): RemainingTimeInfo {
  const targetMs = new Date(paidUntilIso).getTime();
  const diffMs = targetMs - nowMs;
  const isOverdue = diffMs < 0;
  const absMs = Math.abs(diffMs);

  const totalMinutes = Math.floor(absMs / 60_000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const remAfterDays = totalMinutes % (24 * 60);
  const hours = Math.floor(remAfterDays / 60);
  const minutes = remAfterDays % 60;

  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const sign = isOverdue ? "-" : "";
  const formatted = `${sign}${days}d ${hh}h ${mm}m`;

  let urgency: StayUrgency = "ok";
  if (isOverdue) {
    urgency = "overdue";
  } else if (diffMs <= WARNING_THRESHOLD_MS) {
    urgency = "warning";
  }

  const cyclePercent = isOverdue
    ? 0
    : Math.max(4, Math.min(100, Math.round((diffMs / STAY_BLOCK_MS) * 100)));

  return {
    diffMs,
    isOverdue,
    urgency,
    days,
    hours,
    minutes,
    formatted,
    cyclePercent,
  };
}

/** Suma cualquier cantidad exacta de horas (12h media estancia, 24h, 48h o manual) */
export function addStayHours(currentPaidUntilIso: string, hours: number, nowMs: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return currentPaidUntilIso;
  const baseMs = new Date(currentPaidUntilIso).getTime();
  const safeBase = Number.isNaN(baseMs) ? nowMs : baseMs;
  return new Date(safeBase + hours * HOUR_MS).toISOString();
}

export interface ElapsedStayInfo {
  totalMs: number;
  totalMinutes: number;
  totalHours: number;
  days: number;
  hours: number;
  minutes: number;
  /** Formato compacto siempre con días, horas y minutos: "0d 14h 20m", "1d 06h 30m" */
  formatted: string;
  /** Formato legible para reportes finales: "1 día, 6 horas, 30 min" */
  formattedLong: string;
}

/** Calcula el tiempo real de estancia en base a la fecha y hora de ingreso (días, horas, minutos) */
export function getElapsedStay(admittedAtIso: string, endMs: number): ElapsedStayInfo {
  const startMs = new Date(admittedAtIso).getTime();
  const diffMs = Number.isNaN(startMs) ? 0 : Math.max(0, endMs - startMs);
  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const remAfterDays = totalMinutes % (24 * 60);
  const hours = Math.floor(remAfterDays / 60);
  const minutes = remAfterDays % 60;
  const totalHours = Number((diffMs / HOUR_MS).toFixed(2));

  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const formatted = `${days}d ${hh}h ${mm}m`;
  const dayWord = days === 1 ? "día" : "días";
  const hourWord = hours === 1 ? "hora" : "horas";
  const minWord = minutes === 1 ? "minuto" : "minutos";
  const formattedLong = `${days} ${dayWord}, ${hours} ${hourWord}, ${minutes} ${minWord}`;

  return {
    totalMs: diffMs,
    totalMinutes,
    totalHours,
    days,
    hours,
    minutes,
    formatted,
    formattedLong,
  };
}

export function addStayBlocks(currentPaidUntilIso: string, blocks: number, nowMs: number): string {
  return addStayHours(currentPaidUntilIso, blocks * STAY_BLOCK_HOURS, nowMs);
}

/** Convierte un Date/timestamp al formato `YYYY-MM-DDTHH:mm` en zona horaria local para <input type="datetime-local"> */
export function toLocalDateTimeInputValue(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatMoney(value: number): string {
  return new Intl.NumberFormat("es-EC", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatDateTimeShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-EC", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatTimeOnly(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-EC", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

/** Formato fecha exacto de la plantilla Excel: DD/MM/AA (ej. 18/12/26) */
export function formatDateDDMMYY(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${String(d.getFullYear()).slice(-2)}`;
}

/** Formato hora exacto de la plantilla Excel: HH:mm:ss (ej. 21:41:00) */
export function formatTimeHMS(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function getCurrentShift(date = new Date()): "Mañana" | "Tarde" | "Noche" {
  const hour = date.getHours();
  if (hour >= 7 && hour < 14) return "Mañana";
  if (hour >= 14 && hour < 21) return "Tarde";
  return "Noche";
}

function nextDayYmd(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/**
 * Verifica si dos rangos de fechas YYYY-MM-DD se solapan usando intervalo semiabierto
 * [inicio, finEfectivo) donde finEfectivo = max(devolucion, inicio + 1 día).
 * Bloquea el mismo rango o días ocupados (ej. 24->25 vs 24->25, o 24->26 vs 25->26)
 * permitiendo agendar al siguiente paciente el día de devolución (ej. 24->25 seguido de 25->26).
 */
export function doDateRangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  if (!startA || !startB) return false;
  const effEndA = endA && endA > startA ? endA : nextDayYmd(startA);
  const effEndB = endB && endB > startB ? endB : nextDayYmd(startB);
  return startA < effEndB && startB < effEndA;
}
