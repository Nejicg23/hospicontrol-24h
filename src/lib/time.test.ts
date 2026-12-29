import assert from "node:assert/strict";
import {
  addStayBlocks,
  addStayHours,
  doDateRangesOverlap,
  getElapsedStay,
  getPatientPendingBilling,
  getPendingStayAccruals,
  getRemainingTime,
  HALF_STAY_HOURS,
  STAY_BLOCK_HOURS,
} from "./time.ts";

const now = Date.UTC(2026, 11, 22, 12, 0, 0);

// 1. Formato positivo en días, horas y minutos (6h 50m -> 0d 06h 50m)
const plus650 = new Date(now + 410 * 60_000).toISOString();
const rem650 = getRemainingTime(plus650, now);
assert.equal(rem650.formatted, "0d 06h 50m");
assert.equal(rem650.isOverdue, false);
assert.equal(rem650.urgency, "ok");

// 2. Aviso < 2h (50m -> 0d 00h 50m)
const plus0050 = new Date(now + 50 * 60_000).toISOString();
const rem0050 = getRemainingTime(plus0050, now);
assert.equal(rem0050.formatted, "0d 00h 50m");
assert.equal(rem0050.isOverdue, false);
assert.equal(rem0050.urgency, "warning");

// 3. Vencido negativo (-1h 30m y -26h 30m)
const minus130 = new Date(now - 90 * 60_000).toISOString();
const remMinus130 = getRemainingTime(minus130, now);
assert.equal(remMinus130.formatted, "-0d 01h 30m");
assert.equal(remMinus130.isOverdue, true);
assert.equal(remMinus130.urgency, "overdue");

const minus2630 = new Date(now - (26 * 60 + 30) * 60_000).toISOString();
const remMinus2630 = getRemainingTime(minus2630, now);
assert.equal(remMinus2630.formatted, "-1d 02h 30m");
assert.equal(remMinus2630.isOverdue, true);

// 4. Suma de 1 bloque completo (+24h): -0d 01h 30m + 24h = 0d 22h 30m
assert.equal(STAY_BLOCK_HOURS, 24);
const renewed24 = addStayBlocks(minus130, 1, now);
assert.equal(getRemainingTime(renewed24, now).formatted, "0d 22h 30m");

// 5. Suma de 2 bloques (+48h): 0d 00h 50m + 48h = 2d 00h 50m
const renewed48 = addStayBlocks(plus0050, 2, now);
assert.equal(getRemainingTime(renewed48, now).formatted, "2d 00h 50m");

// 6. Suma de media estancia (+12h): -0d 01h 30m + 12h = 0d 10h 30m
assert.equal(HALF_STAY_HOURS, 12);
const renewed12 = addStayHours(minus130, 12, now);
assert.equal(getRemainingTime(renewed12, now).formatted, "0d 10h 30m");

// 7. Cálculo de tiempo de estancia en base a fecha y hora de ingreso (días, horas, minutos)
const admitted30h30mAgo = new Date(now - (30 * 60 + 30) * 60_000).toISOString();
const elapsed1 = getElapsedStay(admitted30h30mAgo, now);
assert.equal(elapsed1.days, 1);
assert.equal(elapsed1.hours, 6);
assert.equal(elapsed1.minutes, 30);
assert.equal(elapsed1.formatted, "1d 06h 30m");
assert.equal(elapsed1.formattedLong, "1 día, 6 horas, 30 minutos");

const admitted14h20mAgo = new Date(now - (14 * 60 + 20) * 60_000).toISOString();
const elapsed2 = getElapsedStay(admitted14h20mAgo, now);
assert.equal(elapsed2.days, 0);
assert.equal(elapsed2.formatted, "0d 14h 20m");
assert.equal(elapsed2.formattedLong, "0 días, 14 horas, 20 minutos");

// 8. Solapamiento de rangos de fecha para bloqueo de Holter / MAPA (semiabierto [inicio, fin))
assert.equal(doDateRangesOverlap("2026-12-24", "2026-12-25", "2026-12-24", "2026-12-25"), true);
assert.equal(doDateRangesOverlap("2026-12-24", "2026-12-26", "2026-12-25", "2026-12-27"), true);
assert.equal(doDateRangesOverlap("2026-12-24", "2026-12-24", "2026-12-24", "2026-12-25"), true);
assert.equal(doDateRangesOverlap("2026-12-24", "2026-12-25", "2026-12-25", "2026-12-26"), false);
assert.equal(doDateRangesOverlap("2026-12-20", "2026-12-21", "2026-12-24", "2026-12-25"), false);

// 9. Estadías automáticas acumulables hasta ser pagadas
const onTrackAccrual = getPendingStayAccruals({ status: "active", paidUntil: plus650, blockRate: 35 }, now);
assert.equal(onTrackAccrual.pendingCount, 0);
assert.equal(onTrackAccrual.pendingAmount, 0);

// Vencido 1h 30m -> 1 estadía automática de 24h ($35)
const onePending = getPendingStayAccruals({ status: "active", paidUntil: minus130, blockRate: 35 }, now);
assert.equal(onePending.pendingCount, 1);
assert.equal(onePending.pendingHours, 24);
assert.equal(onePending.pendingAmount, 35);

// Vencido 26h 30m -> 2 estadías automáticas acumuladas (48h, $90 en habitación de $45)
const twoPending = getPendingStayAccruals({ status: "active", paidUntil: minus2630, blockRate: 45 }, now);
assert.equal(twoPending.pendingCount, 2);
assert.equal(twoPending.pendingHours, 48);
assert.equal(twoPending.pendingAmount, 90);

// Paciente ya dado de alta -> 0 pendientes
const dischargedAccrual = getPendingStayAccruals({ status: "discharged", paidUntil: minus2630, blockRate: 45 }, now);
assert.equal(dischargedAccrual.pendingCount, 0);

// 10. Consolidado de facturación pendiente al momento del alta (días sin pagar + órdenes impagas)
const sampleOrders = [
  { id: "o1", admissionId: "adm-1", patientName: "María López", status: "pendiente", estimatedAmount: 25 },
  { id: "o2", admissionId: "adm-1", patientName: "María López", status: "pagada", estimatedAmount: 40 },
  { id: "o3", admissionId: null, patientName: "Maria Lopez", status: "pendiente", estimatedAmount: 15.5 },
  { id: "o4", admissionId: "adm-2", patientName: "Otro Paciente", status: "pendiente", estimatedAmount: 80 },
];
const pendingBeforeDischarge = getPatientPendingBilling(
  { id: "adm-1", patientName: "María López", status: "active", paidUntil: minus2630, blockRate: 35 },
  sampleOrders,
  now
);
assert.equal(pendingBeforeDischarge.hasPendingBilling, true);
assert.equal(pendingBeforeDischarge.stayAccrual.pendingCount, 2);
assert.equal(pendingBeforeDischarge.stayAccrual.pendingAmount, 70);
assert.equal(pendingBeforeDischarge.unpaidOrdersCount, 2);
assert.equal(pendingBeforeDischarge.unpaidOrdersAmount, 40.5);
assert.equal(pendingBeforeDischarge.totalPendingAmount, 110.5);

const clearBeforeDischarge = getPatientPendingBilling(
  { id: "adm-3", patientName: "Carlos Vera", status: "active", paidUntil: plus650, blockRate: 35 },
  sampleOrders,
  now
);
assert.equal(clearBeforeDischarge.hasPendingBilling, false);
assert.equal(clearBeforeDischarge.totalPendingAmount, 0);

console.log("OK: todas las pruebas de estancia, estadías automáticas, alerta de alta y rangos Holter pasaron correctamente.");
