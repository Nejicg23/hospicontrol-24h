"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ClipboardCheck,
  Clock,
  CreditCard,
  Download,
  Edit3,
  FileBadge,
  Phone,
  Printer,
  Receipt,
  Scan,
  ShieldAlert,
  Stethoscope,
  User,
  X,
} from "lucide-react";
import type { Admission, Bed, Doctor, PaymentOrder, Room, Voucher, VoucherKind } from "@/types/hospital";
import {
  formatDateDDMMYY,
  formatDateTimeShort,
  formatMoney,
  formatTimeOnly,
  getElapsedStay,
  getPatientPendingBilling,
  getRemainingTime,
} from "@/lib/time";
import { exportSinglePatientSheetXlsx } from "@/lib/excel-export";

interface MedicalSheetDrawerProps {
  admission: Admission | null;
  beds: Bed[];
  rooms: Room[];
  doctors: Doctor[];
  vouchers: Voucher[];
  paymentOrders: PaymentOrder[];
  nowMs: number;
  canAdmitPatient: boolean;
  canCreateVoucher: boolean;
  canCreatePaymentOrder: boolean;
  onClose: () => void;
  onOpenVoucherModal: (admissionId: string, kind: VoucherKind, hours?: number) => void;
  onOpenQuickStayPay: (admissionId: string) => void;
  onPrintPendingStayA5: (admissionId: string) => void;
  onPrintVoucherA5: (voucher: Voucher) => void;
  onOpenPaymentOrders: () => void;
  onUpdateMedicalSheet: (admissionId: string, patch: Partial<Admission>) => void;
  onOpenDischargeModal: (admissionId: string) => void;
}

export function MedicalSheetDrawer({
  admission,
  beds,
  rooms,
  doctors,
  vouchers,
  paymentOrders,
  nowMs,
  canAdmitPatient,
  canCreateVoucher,
  canCreatePaymentOrder,
  onClose,
  onOpenVoucherModal,
  onOpenQuickStayPay,
  onPrintPendingStayA5,
  onPrintVoucherA5,
  onOpenPaymentOrders,
  onUpdateMedicalSheet,
  onOpenDischargeModal,
}: MedicalSheetDrawerProps) {
  const [tab, setTab] = useState<"clinica" | "cuenta">("clinica");
  const [editingClinical, setEditingClinical] = useState(false);

  // Estados de edición rápida de ficha médica
  const [editBillingClient, setEditBillingClient] = useState("");
  const [editDocumentId, setEditDocumentId] = useState("");
  const [editMedicalRecordNumber, setEditMedicalRecordNumber] = useState("");
  const [editDiagnosis, setEditDiagnosis] = useState("");
  const [editAdmittingDoctor, setEditAdmittingDoctor] = useState("");
  const [editAttendingDoctor, setEditAttendingDoctor] = useState("");
  const [editEmergencyName, setEditEmergencyName] = useState("");
  const [editEmergencyPhone, setEditEmergencyPhone] = useState("");

  const patientVouchers = useMemo(
    () => (admission ? vouchers.filter((v) => v.admissionId === admission.id) : []),
    [admission, vouchers]
  );

  if (!admission) return null;

  const bed = beds.find((b) => b.id === admission.bedId);
  const room = bed ? rooms.find((r) => r.id === bed.roomId) : undefined;
  const rem = getRemainingTime(admission.paidUntil, nowMs);
  const pendingBilling = getPatientPendingBilling(admission, paymentOrders, nowMs);
  const accrual = pendingBilling.stayAccrual;
  const stayEndMs =
    admission.status === "discharged" && admission.dischargedAt
      ? new Date(admission.dischargedAt).getTime()
      : nowMs;
  const elapsedStay = getElapsedStay(admission.admittedAt, stayEndMs);

  const activeVouchers = patientVouchers.filter((v) => !v.voided);
  const totalAmount = activeVouchers.reduce((sum, v) => sum + v.amount, 0);

  const startEdit = () => {
    setEditBillingClient(admission.billingClientName || admission.patientName);
    setEditDocumentId(admission.documentId || "");
    setEditMedicalRecordNumber(admission.medicalRecordNumber || "");
    setEditDiagnosis(admission.diagnosis);
    setEditAdmittingDoctor(admission.admittingDoctor || "");
    setEditAttendingDoctor(admission.attendingDoctor || "");
    setEditEmergencyName(admission.emergencyContactName || "");
    setEditEmergencyPhone(admission.emergencyContactPhone || "");
    setEditingClinical(true);
  };

  const saveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateMedicalSheet(admission.id, {
      billingClientName: editBillingClient.trim() || admission.patientName,
      documentId: editDocumentId.trim(),
      medicalRecordNumber: editMedicalRecordNumber.trim(),
      diagnosis: editDiagnosis.trim() || admission.diagnosis,
      admittingDoctor: editAdmittingDoctor.trim() || admission.admittingDoctor,
      attendingDoctor: editAttendingDoctor.trim() || admission.attendingDoctor,
      emergencyContactName: editEmergencyName.trim(),
      emergencyContactPhone: editEmergencyPhone.trim(),
    });
    setEditingClinical(false);
  };

  const handleExportSingleExcel = () => {
    void exportSinglePatientSheetXlsx({
      admission,
      roomName: room?.name ?? "Egresado",
      bedCode: bed?.code ?? "Alta",
      vouchers: patientVouchers,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-3xl flex-col bg-brand-neutral shadow-2xl lg:max-w-4xl">
        {/* Cabecera clínica Fundasen */}
        <div className="border-b-2 border-brand-gold bg-brand-navy px-6 py-5 text-white">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg border border-brand-gold/50 bg-brand-gold/20 px-2.5 py-0.5 text-xs font-bold text-brand-gold-soft">
                  {bed?.code ?? "Alta"} · {room?.name ?? "Egresado"}
                </span>
                <span className="rounded-lg bg-white/15 px-2 py-0.5 text-xs font-semibold text-white">
                  Sangre {admission.bloodType}
                </span>
                {admission.age !== null && (
                  <span className="text-xs text-white/80">
                    {admission.age} años · {admission.sex}
                  </span>
                )}
              </div>
              <h3 className="mt-2 font-heading text-lg font-bold tracking-tight text-white">
                {admission.patientName}
              </h3>
              <p className="text-xs text-white/75">
                Cédula: {admission.documentId || "—"} · H.C. #: {admission.medicalRecordNumber || "—"}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-white/80 hover:bg-white/15"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Alerta de Alergias solo si existen registradas */}
          {admission.allergies.length > 0 && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-100/80 px-3 py-2 text-xs font-bold text-rose-900">
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
              <span>ALERGIAS: {admission.allergies.join(" · ")}</span>
            </div>
          )}
        </div>

        {/* Reloj 24h + Acciones rápidas */}
        <div className="border-b border-slate-200 bg-white px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`tabular-clock flex h-14 min-w-[104px] flex-col items-center justify-center rounded-2xl border-2 px-3 ${
                  rem.isOverdue
                    ? "border-rose-300 bg-rose-100/90 text-rose-800"
                    : "border-emerald-300 bg-emerald-100/80 text-emerald-800"
                }`}
              >
                <span className="whitespace-nowrap text-sm font-black leading-none">{rem.formatted}</span>
                <span className="mt-1 text-[9px] font-bold uppercase">
                  {rem.isOverdue ? "Vencido" : "Saldo 24h"}
                </span>
              </div>
              <div className="text-xs">
                <p className="font-bold text-slate-800">
                  Estancia: <span className="text-emerald-700">{elapsedStay.formattedLong}</span>
                </p>
                <p className="text-slate-500">
                  Ingreso: {formatDateTimeShort(admission.admittedAt)} · Corte: {formatDateTimeShort(admission.paidUntil)}
                </p>
                <p className="font-bold text-blue-700">Cuenta acumulada: {formatMoney(totalAmount)}</p>
              </div>
            </div>

            {admission.status === "active" && (canCreateVoucher || canCreatePaymentOrder) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {canCreateVoucher && (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenVoucherModal(admission.id, "stay", 12)}
                      className="inline-flex items-center gap-1 rounded-xl border border-teal-200 bg-teal-100 px-2.5 py-2 text-xs font-extrabold text-teal-900 hover:bg-teal-200/80"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      +12h
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenVoucherModal(admission.id, "stay", 24)}
                      className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-100 px-2.5 py-2 text-xs font-extrabold text-emerald-900 hover:bg-emerald-200/80"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      +24h
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenVoucherModal(admission.id, "consumption")}
                      className="inline-flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-100 px-2.5 py-2 text-xs font-extrabold text-sky-900 hover:bg-sky-200/80"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      +Ítem
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenVoucherModal(admission.id, "visit")}
                      className="inline-flex items-center gap-1 rounded-xl border border-violet-200 bg-violet-100 px-2.5 py-2 text-xs font-extrabold text-violet-900 hover:bg-violet-200/80"
                    >
                      <Stethoscope className="h-3.5 w-3.5" />
                      +Visita
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenVoucherModal(admission.id, "imaging")}
                      className="inline-flex items-center gap-1 rounded-xl border border-cyan-200 bg-cyan-100 px-2.5 py-2 text-xs font-extrabold text-cyan-900 hover:bg-cyan-200/80"
                    >
                      <Scan className="h-3.5 w-3.5" />
                      +Imagen.
                    </button>
                  </>
                )}
                {canCreatePaymentOrder && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenPaymentOrders();
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-brand-cyan px-3 py-2 text-xs font-bold text-white hover:bg-brand-cyan-dark"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    Orden a Pagar
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Pestañas internas */}
        <div className="grid grid-cols-2 border-b border-slate-200 bg-white px-4">
          {[
            { id: "clinica" as const, label: "Ficha Médica" },
            { id: "cuenta" as const, label: `Proced./Ítems (${activeVouchers.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`border-b-2 py-3 text-xs font-bold transition ${
                tab === item.id
                  ? "border-brand-burgundy text-brand-burgundy"
                  : "border-transparent text-slate-500 hover:text-brand-navy"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Contenido scrollable */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 lg:p-7">
          {accrual.pendingCount > 0 && (
            <div className="mb-4 rounded-2xl border-2 border-brand-gold bg-brand-gold-soft/85 p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-brand-gold-dark">
                    Estadías automáticas acumuladas pendientes
                  </p>
                  <p className="font-heading text-sm font-bold text-brand-burgundy">
                    {accrual.pendingCount} estadía(s) de 24h ({accrual.pendingHours}h) ·{" "}
                    {formatMoney(accrual.pendingAmount)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onPrintPendingStayA5(admission.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-brand-navy-border bg-brand-white px-3 py-1.5 text-xs font-bold text-brand-navy hover:bg-brand-navy-soft"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Orden A5
                  </button>
                  {canCreateVoucher && (
                    <button
                      type="button"
                      onClick={() => onOpenQuickStayPay(admission.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-brand-burgundy px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-burgundy-dark"
                    >
                      <CreditCard className="h-3.5 w-3.5 text-brand-gold" />
                      Pagar Estadía(s)
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-2.5 max-h-28 space-y-1 overflow-y-auto">
                {accrual.pendingBlocks.map((blk) => (
                  <div
                    key={blk.index}
                    className="flex items-center justify-between rounded-lg bg-brand-white px-2.5 py-1 text-[11px]"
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
            </div>
          )}

          {tab === "clinica" && !editingClinical && (
            <div className="space-y-4">
              {/* Cliente de Facturación e Identificación */}
              <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 shadow-xs">
                <div className="mb-2 flex items-center gap-1.5">
                  <FileBadge className="h-4 w-4 text-amber-700" />
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                    Cliente de Facturación e Identificación
                  </h4>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="rounded-xl bg-white p-2.5 sm:col-span-3">
                    <span className="text-[10px] font-bold uppercase text-slate-400">
                      Cliente (Factura a nombre de)
                    </span>
                    <p className="mt-0.5 text-sm font-extrabold text-slate-900">
                      {admission.billingClientName || admission.patientName}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-2.5">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Cédula</span>
                    <p className="mt-0.5 text-xs font-bold text-slate-900">
                      {admission.documentId || "No registrada"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-2.5">
                    <span className="text-[10px] font-bold uppercase text-slate-400"># Historia Clínica</span>
                    <p className="mt-0.5 text-xs font-bold text-slate-900">
                      {admission.medicalRecordNumber || "No registrada"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-2.5">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Tiempo de Estancia</span>
                    <p className="mt-0.5 text-xs font-extrabold text-emerald-700">
                      {elapsedStay.formatted}
                    </p>
                  </div>
                </div>
              </div>

              {/* Diagnóstico */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Stethoscope className="h-4 w-4 text-blue-600" />
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                      Diagnóstico Principal
                    </h4>
                  </div>
                  {canAdmitPatient && (
                    <button
                      type="button"
                      onClick={startEdit}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Editar ficha
                    </button>
                  )}
                </div>
                <p className="text-sm font-semibold leading-relaxed text-slate-900">
                  {admission.diagnosis}
                </p>
              </div>

              {/* Equipo médico */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="mb-2.5 flex items-center gap-1.5">
                  <Stethoscope className="h-4 w-4 text-indigo-600" />
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    Médicos Asignados
                  </h4>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="rounded-xl bg-slate-50 p-3">
                    <span className="text-[10px] font-bold uppercase text-slate-400">
                      Médico de Ingreso
                    </span>
                    <p className="mt-0.5 text-sm font-bold text-slate-900">
                      {admission.admittingDoctor || "Sin asignar"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <span className="text-[10px] font-bold uppercase text-slate-400">
                      Médico Tratante
                    </span>
                    <p className="mt-0.5 text-sm font-bold text-slate-900">
                      {admission.attendingDoctor || "Sin asignar"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Contacto familiar / emergencia */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="mb-2 flex items-center gap-1.5">
                  <User className="h-4 w-4 text-indigo-600" />
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    Familiar Responsable / Emergencia
                  </h4>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {admission.emergencyContactName || "No registrado"}
                    </p>
                    <p className="text-xs text-slate-500">
                      {admission.emergencyContactPhone || "Sin teléfono"}
                    </p>
                  </div>
                  {admission.emergencyContactPhone && (
                    <a
                      href={`tel:${admission.emergencyContactPhone}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      Llamar
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === "clinica" && editingClinical && (
            <form onSubmit={saveEdit} className="space-y-3.5 rounded-2xl border border-blue-200 bg-white p-4">
              <datalist id="sheet-doctors-list">
                {doctors.map((d) => (
                  <option key={d.id} value={d.fullName} />
                ))}
              </datalist>
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-blue-800">
                Actualizar Ficha Médica
              </h4>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  CLIENTE (A nombre de quien van las facturas)
                </label>
                <input
                  type="text"
                  value={editBillingClient}
                  onChange={(e) => setEditBillingClient(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                />
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">Cédula</label>
                  <input
                    type="text"
                    value={editDocumentId}
                    onChange={(e) => setEditDocumentId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600"># Historia Clínica</label>
                  <input
                    type="text"
                    value={editMedicalRecordNumber}
                    onChange={(e) => setEditMedicalRecordNumber(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">Médico de Ingreso</label>
                  <input
                    type="text"
                    list="sheet-doctors-list"
                    value={editAdmittingDoctor}
                    onChange={(e) => setEditAdmittingDoctor(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">Médico Tratante</label>
                  <input
                    type="text"
                    list="sheet-doctors-list"
                    value={editAttendingDoctor}
                    onChange={(e) => setEditAttendingDoctor(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">Diagnóstico</label>
                <input
                  type="text"
                  value={editDiagnosis}
                  onChange={(e) => setEditDiagnosis(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    Familiar Responsable
                  </label>
                  <input
                    type="text"
                    value={editEmergencyName}
                    onChange={(e) => setEditEmergencyName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    Teléfono de Emergencia
                  </label>
                  <input
                    type="tel"
                    value={editEmergencyPhone}
                    onChange={(e) => setEditEmergencyPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingClinical(false)}
                  className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl border border-sky-300 bg-sky-200 px-4 py-2 text-xs font-extrabold text-sky-950 hover:bg-sky-300/80"
                >
                  Guardar Cambios
                </button>
              </div>
            </form>
          )}

          {tab === "cuenta" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-slate-600">
                  Total activo: <span className="text-sm font-black text-slate-900">{formatMoney(totalAmount)}</span>
                </p>
                <button
                  type="button"
                  onClick={handleExportSingleExcel}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-100 px-3 py-1.5 text-xs font-extrabold text-emerald-900 hover:bg-emerald-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  Excel Individual
                </button>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                <table className="w-full min-w-[460px] text-left text-xs">
                  <thead className="bg-slate-100 text-[10px] font-extrabold uppercase text-slate-600">
                    <tr>
                      <th className="px-2.5 py-2.5">N° Comp.</th>
                      <th className="px-2.5 py-2.5">Descripción</th>
                      <th className="px-2.5 py-2.5 text-right">Valor</th>
                      <th className="px-2.5 py-2.5">Usuario</th>
                      <th className="px-2.5 py-2.5">Fecha</th>
                      <th className="w-10 px-2 py-2.5 text-center">A5</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {patientVouchers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                          Sin comprobantes registrados todavía.
                        </td>
                      </tr>
                    ) : (
                      patientVouchers.map((v) => (
                        <tr key={v.id} className={v.voided ? "bg-slate-50 opacity-50 line-through" : ""}>
                          <td className="whitespace-nowrap px-2.5 py-2.5 font-mono font-bold text-slate-900">
                            {v.receiptNumber}
                          </td>
                          <td className="px-2.5 py-2.5 text-slate-700">
                            <p className="font-semibold">
                              {v.description}
                              {v.doctorName ? ` — ${v.doctorName}` : ""}
                            </p>
                            {v.hoursAdded > 0 && (
                              <p className="text-[10px] font-bold text-emerald-700">+{v.hoursAdded}h</p>
                            )}
                          </td>
                          <td className="tabular-clock whitespace-nowrap px-2.5 py-2.5 text-right font-extrabold text-slate-900">
                            {formatMoney(v.amount)}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2.5 font-bold uppercase text-slate-700">
                            {v.recordedByName}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2.5 text-slate-500">
                            {formatDateDDMMYY(v.createdAt)}
                          </td>
                          <td className="px-2 py-2.5 text-center">
                            {!v.voided && (
                              <button
                                type="button"
                                onClick={() => onPrintVoucherA5(v)}
                                title="Imprimir comprobante en formato A5"
                                className="rounded-lg p-1 text-brand-navy hover:bg-brand-navy-soft"
                              >
                                <Printer className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer: Generar Alta Médica e Informe Final */}
        {(admission.status !== "active" || canAdmitPatient) && (
          <div className="space-y-2 border-t border-slate-200 bg-white px-5 py-3.5">
            {admission.status === "active" && pendingBilling.hasPendingBilling && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-brand-burgundy-border bg-brand-burgundy-soft px-3 py-2 text-[11px] font-bold text-brand-burgundy">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Facturación pendiente:{" "}
                    {[
                      pendingBilling.stayAccrual.pendingCount > 0
                        ? `${pendingBilling.stayAccrual.pendingCount} día(s) sin pagar`
                        : null,
                      pendingBilling.unpaidOrdersCount > 0
                        ? `${pendingBilling.unpaidOrdersCount} orden(es) impaga(s)`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" + ")}
                  </span>
                </span>
                <span className="tabular-clock shrink-0">
                  {formatMoney(pendingBilling.totalPendingAmount)}
                </span>
              </div>
            )}
            {admission.status === "active" ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDischargeModal(admission.id);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-burgundy py-3.5 font-heading text-xs font-bold uppercase tracking-wide text-white shadow-xs transition hover:bg-brand-burgundy-dark"
              >
                <ClipboardCheck className="h-4 w-4 text-brand-gold" />
                Generar Alta Médica e Informe Final
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDischargeModal(admission.id);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy py-3.5 font-heading text-xs font-bold uppercase tracking-wide text-white shadow-xs transition hover:bg-brand-navy-dark"
              >
                <ClipboardCheck className="h-4 w-4 text-brand-gold" />
                Ver Informe Final de Alta Médica
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
