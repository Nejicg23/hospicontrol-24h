"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ClipboardList,
  Cloud,
  FileSpreadsheet,
  HardDrive,
  HeartPulse,
  LayoutGrid,
  Lock,
  Mail,
  Receipt,
  RefreshCw,
  Syringe,
  UserCheck,
} from "lucide-react";
import type { PaymentOrder, ScreenTab, Voucher, VoucherKind } from "@/types/hospital";
import { useHospitalStore } from "@/hooks/useHospitalStore";
import {
  formatDateDDMMYY,
  formatMoney,
  formatTimeOnly,
  getPendingStayAccruals,
} from "@/lib/time";
import { ROLE_META } from "@/lib/permissions";
import { FundasenBrandMark } from "@/components/FundasenBrandMark";
import { DashboardScreen } from "@/components/DashboardScreen";
import { PaymentOrdersScreen } from "@/components/PaymentOrdersScreen";
import { ConsumosScreen } from "@/components/ConsumosScreen";
import { IngresoExcelScreen } from "@/components/IngresoExcelScreen";
import { HolterMapaScreen } from "@/components/HolterMapaScreen";
import { VaccinesScreen } from "@/components/VaccinesScreen";
import { VoucherModal } from "@/components/VoucherModal";
import { MedicalSheetDrawer } from "@/components/MedicalSheetDrawer";
import { AdmissionModal } from "@/components/AdmissionModal";
import { MedicalDischargeModal } from "@/components/MedicalDischargeModal";
import { FloorPlanConfigModal } from "@/components/FloorPlanConfigModal";
import { SupabaseAuthModal, type AdminModalTab } from "@/components/SupabaseAuthModal";
import { RoleSwitcherModal } from "@/components/RoleSwitcherModal";
import { QuickStayPayModal } from "@/components/QuickStayPayModal";
import { PaymentSlipA5Modal, type PaymentSlipA5Data } from "@/components/PaymentSlipA5Modal";

export function HospitalApp() {
  const {
    state,
    loading,
    nowMs,
    supabaseEnabled,
    authUser,
    activeOperator,
    activeRole,
    permissions,
    selectActiveOperator,
    syncMode,
    toast,
    nextReceiptSuggestion,
    activeAdmissionsByBed,
    signInWithSupabase,
    signOutSupabase,
    addVoucher,
    voidVoucher,
    admitPatient,
    dischargePatient,
    updateMedicalSheet,
    addRoom,
    renameRoom,
    updateRoomRate,
    addBedToRoom,
    renameBed,
    removeBed,
    removeRoom,
    addImagingType,
    updateImagingType,
    removeImagingType,
    addOperator,
    updateOperator,
    removeOperator,
    addPaymentOrder,
    markPaymentOrderPaid,
    cancelPaymentOrder,
    addMonitoringDevice,
    removeMonitoringDevice,
    addDeviceBooking,
    updateDeviceBookingStatus,
    addVaccineCatalogItem,
    updateVaccineCatalogItem,
    removeVaccineCatalogItem,
    addVaccineAssignment,
    updateVaccineAssignmentStatus,
    setActiveUser,
    refreshData,
  } = useHospitalStore();

  const [activeScreen, setActiveScreen] = useState<ScreenTab>("dashboard");
  const [selectedAdmissionId, setSelectedAdmissionId] = useState<string | null>(null);
  const [dischargeAdmissionId, setDischargeAdmissionId] = useState<string | null>(null);
  const [voucherModal, setVoucherModal] = useState<{
    open: boolean;
    admissionId?: string;
    kind: VoucherKind;
    hours?: number;
    prefillOrder?: PaymentOrder | null;
  }>({ open: false, kind: "stay", hours: 24, prefillOrder: null });
  const [admissionModal, setAdmissionModal] = useState<{ open: boolean; bedId?: string }>({
    open: false,
  });
  const [floorConfigOpen, setFloorConfigOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [adminModalTab, setAdminModalTab] = useState<AdminModalTab>("operators");
  const [roleSwitcherOpen, setRoleSwitcherOpen] = useState(false);
  const [quickStayAdmId, setQuickStayAdmId] = useState<string | null>(null);
  const [a5SlipData, setA5SlipData] = useState<PaymentSlipA5Data | null>(null);

  // Estado del acceso Admin inicial cuando Supabase está configurado sin sesión
  const [gateEmail, setGateEmail] = useState("");
  const [gatePassword, setGatePassword] = useState("");
  const [gateSubmitting, setGateSubmitting] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);

  // Registro del Service Worker PWA (con actualización inmediata al cambiar versión)
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => reg.update().catch(() => undefined))
        .catch(() => undefined);
    }
  }, []);

  const pendingOrdersCount = useMemo(() => {
    const manualPending = state.paymentOrders.filter((o) => o.status === "pendiente").length;
    const stayPendingPatients = state.admissions.filter((a) => {
      if (a.status !== "active") return false;
      return (
        getPendingStayAccruals(
          { status: a.status, paidUntil: a.paidUntil, blockRate: a.blockRate },
          nowMs
        ).pendingCount > 0
      );
    }).length;
    return manualPending + stayPendingPatients;
  }, [state.paymentOrders, state.admissions, nowMs]);

  const buildPendingStayA5Data = (admissionId: string): PaymentSlipA5Data | null => {
    const adm = state.admissions.find((a) => a.id === admissionId);
    if (!adm) return null;
    const accrual = getPendingStayAccruals(
      { status: adm.status, paidUntil: adm.paidUntil, blockRate: adm.blockRate },
      nowMs
    );
    const bed = adm.bedId ? state.beds.find((b) => b.id === adm.bedId) : undefined;
    const room = bed ? state.rooms.find((r) => r.id === bed.roomId) : undefined;
    const roomLabel = room
      ? `${room.name}${bed ? ` (${bed.code})` : ""}`
      : bed
        ? `Cama ${bed.code}`
        : "Hospitalización";

    const lines =
      accrual.pendingBlocks.length > 0
        ? accrual.pendingBlocks.map((blk) => ({
            concept: `Estadía Hospitalaria 24h (#${blk.index})`,
            detail: `${formatDateDDMMYY(blk.periodStartIso)} ${formatTimeOnly(blk.periodStartIso)} → ${formatDateDDMMYY(blk.periodEndIso)} ${formatTimeOnly(blk.periodEndIso)}`,
            quantity: 1,
            amount: blk.amount,
          }))
        : [
            {
              concept: "Estadía Hospitalaria (24h)",
              detail: `${roomLabel} · Tarifa 24h: ${formatMoney(adm.blockRate)}`,
              quantity: 1,
              amount: adm.blockRate,
            },
          ];

    const totalAmount =
      accrual.pendingBlocks.length > 0 ? accrual.pendingAmount : adm.blockRate;

    return {
      mode: "orden",
      documentNumber: `EST-${formatDateDDMMYY(new Date(nowMs).toISOString()).replaceAll("/", "")}`,
      patientName: adm.patientName,
      billingClientName: adm.billingClientName || adm.patientName,
      documentId: adm.documentId,
      medicalRecordNumber: adm.medicalRecordNumber,
      roomLabel,
      doctorName: adm.attendingDoctor,
      stayPeriodSummary:
        accrual.pendingBlocks.length > 0
          ? `${accrual.pendingCount} estadía(s) acumulada(s) (${accrual.pendingHours}h)`
          : "24 horas",
      lines,
      totalAmount,
      recordedByName: activeOperator?.username || state.activeUser || "CAJA",
      issuedAtIso: new Date(nowMs).toISOString(),
    };
  };

  const buildVoucherA5Data = (voucher: Voucher): PaymentSlipA5Data => {
    const adm = state.admissions.find((a) => a.id === voucher.admissionId);
    const bed = adm?.bedId ? state.beds.find((b) => b.id === adm.bedId) : undefined;
    const room = bed ? state.rooms.find((r) => r.id === bed.roomId) : undefined;
    const roomLabel = room
      ? `${room.name}${bed ? ` (${bed.code})` : ""}`
      : bed
        ? `Cama ${bed.code}`
        : "Hospitalización";

    const lines =
      voucher.items && voucher.items.length > 0
        ? voucher.items.map((it) => ({
            concept: `[${it.modality}] ${it.name}`,
            quantity: it.quantity,
            amount: it.subtotal,
          }))
        : [
            {
              concept: voucher.description,
              detail: voucher.doctorName
                ? `Médico: ${voucher.doctorName}`
                : voucher.hoursAdded > 0
                  ? `Tiempo acreditado: +${voucher.hoursAdded}h`
                  : undefined,
              quantity: 1,
              amount: voucher.amount,
            },
          ];

    return {
      mode: "comprobante",
      documentNumber: voucher.receiptNumber,
      patientName: voucher.patientName,
      billingClientName: adm?.billingClientName || voucher.patientName,
      documentId: adm?.documentId,
      medicalRecordNumber: adm?.medicalRecordNumber,
      roomLabel,
      doctorName: voucher.doctorName || adm?.attendingDoctor,
      stayPeriodSummary: voucher.hoursAdded > 0 ? `+${voucher.hoursAdded} horas` : undefined,
      lines,
      totalAmount: voucher.amount,
      receiptNumber: voucher.receiptNumber,
      recordedByName: voucher.recordedByName,
      issuedAtIso: voucher.createdAt,
    };
  };

  const handlePrintPendingStayA5 = (admissionId: string) => {
    const slip = buildPendingStayA5Data(admissionId);
    if (slip) setA5SlipData(slip);
  };

  const buildPaymentOrderA5Data = (order: PaymentOrder): PaymentSlipA5Data => {
    const adm = order.admissionId
      ? state.admissions.find((a) => a.id === order.admissionId)
      : undefined;
    const bed = adm?.bedId ? state.beds.find((b) => b.id === adm.bedId) : undefined;
    const room = bed ? state.rooms.find((r) => r.id === bed.roomId) : undefined;
    const roomLabel = room
      ? `${room.name}${bed ? ` (${bed.code})` : ""}`
      : order.bedCode
        ? `Cama ${order.bedCode}`
        : "Ambulatorio";
    const lines =
      order.items.length > 0
        ? order.items.map((it) => ({
            concept: `[${it.modality}] ${it.name}`,
            quantity: it.quantity,
            amount: it.subtotal,
          }))
        : [
            {
              concept: order.description,
              detail: order.doctorName
                ? `Médico: ${order.doctorName}`
                : order.hoursRequested > 0
                  ? `Tiempo solicitado: +${order.hoursRequested}h`
                  : undefined,
              quantity: 1,
              amount: order.estimatedAmount,
            },
          ];

    return {
      mode: order.status === "pagada" ? "comprobante" : "orden",
      documentNumber:
        order.status === "pagada" && order.receiptNumber ? order.receiptNumber : order.orderNumber,
      patientName: order.patientName,
      billingClientName: adm?.billingClientName || order.patientName,
      documentId: adm?.documentId,
      medicalRecordNumber: adm?.medicalRecordNumber,
      roomLabel,
      doctorName: order.doctorName || adm?.attendingDoctor,
      lines,
      totalAmount: order.estimatedAmount,
      receiptNumber: order.status === "pagada" ? order.receiptNumber : undefined,
      recordedByName:
        order.status === "pagada"
          ? order.paidByName || activeOperator?.username || state.activeUser || "CAJA"
          : order.requestedByName,
      issuedAtIso: order.paidAt || order.createdAt,
      notes: order.notes || undefined,
    };
  };

  const navItems = useMemo(() => {
    const all: {
      id: ScreenTab;
      label: string;
      shortLabel: string;
      icon: typeof LayoutGrid;
      allowed: boolean;
      badge?: number;
    }[] = [
      {
        id: "dashboard",
        label: "1. Dashboard Principal",
        shortLabel: "Dashboard",
        icon: LayoutGrid,
        allowed: true,
      },
      {
        id: "ordenes",
        label: "2. Órdenes a Pagar",
        shortLabel: "Órdenes",
        icon: ClipboardList,
        allowed: permissions.create_payment_order || permissions.create_voucher,
        badge: pendingOrdersCount,
      },
      {
        id: "consumos",
        label: "3. Procedimientos / Ítems",
        shortLabel: "Proced./Ítems",
        icon: Receipt,
        allowed: permissions.create_voucher || permissions.void_voucher || permissions.view_reports,
      },
      {
        id: "ingresos",
        label: "4. Ingreso / Excel",
        shortLabel: "Excel / Alta",
        icon: FileSpreadsheet,
        allowed: permissions.view_reports || permissions.admit_patient,
      },
      {
        id: "holter",
        label: "5. Holter / MAPA",
        shortLabel: "Holter/MAPA",
        icon: HeartPulse,
        allowed: permissions.manage_holter || permissions.create_voucher,
      },
      {
        id: "vacunas",
        label: "6. Vacunas",
        shortLabel: "Vacunas",
        icon: Syringe,
        allowed: permissions.manage_vaccines || permissions.create_voucher,
      },
    ];
    return all.filter((item) => item.allowed);
  }, [permissions, pendingOrdersCount]);

  // Si al cambiar de rol la pestaña actual ya no está permitida, volver al Dashboard
  useEffect(() => {
    if (!navItems.some((item) => item.id === activeScreen)) {
      setActiveScreen("dashboard");
    }
  }, [navItems, activeScreen]);

  // Pantalla de carga inicial luminosa
  if (supabaseEnabled && loading) {
    return (
      <div className="hc-canvas flex min-h-screen flex-col items-center justify-center p-6 text-slate-800">
        <div className="hc-card hc-modal-in rounded-3xl px-10 py-8 text-center">
          <div className="mx-auto flex justify-center">
            <FundasenBrandMark variant="on-light" />
          </div>
          <p className="mt-4 font-accent text-xs tracking-wider text-brand-burgundy uppercase">
            TU SALUD NOS IMPORTA
          </p>
          <p className="mt-2.5 flex items-center justify-center gap-2 text-xs font-medium text-slate-600">
            <Activity className="h-4 w-4 animate-pulse text-brand-cyan" />
            Conectando sistema clínico con Supabase...
          </p>
        </div>
      </div>
    );
  }

  // Pantalla de Acceso Inicial a la Estación
  if (supabaseEnabled && !authUser) {
    const handleGateSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setGateSubmitting(true);
      setGateError(null);
      const res = await signInWithSupabase(gateEmail.trim(), gatePassword);
      setGateSubmitting(false);
      if (res.error) setGateError(res.error);
    };

    return (
      <div className="hc-canvas flex min-h-screen flex-col items-center justify-center p-4 sm:p-6">
        <div className="hc-card hc-modal-in w-full max-w-md overflow-hidden rounded-3xl">
          <div className="hc-grad-burgundy relative border-b-4 border-brand-gold px-6 py-7 text-white">
            <div className="flex justify-center">
              <FundasenBrandMark variant="on-dark" />
            </div>
            <p className="mt-4 text-center font-accent text-xs tracking-widest text-brand-gold-soft uppercase">
              “TU SALUD NOS IMPORTA”
            </p>
            <p className="mt-1 text-center text-[11px] text-white/80">
              Arquidiócesis de Guayaquil · Acceso Institucional
            </p>
          </div>

          <form onSubmit={handleGateSubmit} className="space-y-4 p-6 sm:p-7">
            <p className="hc-grad-navy-soft rounded-2xl border border-brand-navy-border px-4 py-3 text-xs leading-relaxed text-brand-navy">
              Inicia sesión <strong>una sola vez</strong> en esta estación para conectar con Supabase y luego seleccionar tu usuario (<strong>Admin</strong>, <strong>Caja</strong> o <strong>Enfermería</strong>).
            </p>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Correo Institucional
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={gateEmail}
                  onChange={(e) => setGateEmail(e.target.value)}
                  placeholder="admin@fundasen.org.ec"
                  className="w-full rounded-xl border border-slate-300 bg-brand-white py-2.5 pr-3 pl-10 text-sm text-slate-800 transition duration-200 focus:border-brand-cyan focus:ring-2 focus:ring-brand-cyan/20 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Contraseña
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={gatePassword}
                  onChange={(e) => setGatePassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 bg-brand-white py-2.5 pr-3 pl-10 text-sm text-slate-800 transition duration-200 focus:border-brand-cyan focus:ring-2 focus:ring-brand-cyan/20 focus:outline-none"
                />
              </div>
            </div>

            {gateError && (
              <div className="hc-grad-burgundy-soft rounded-xl border border-brand-burgundy-border px-3.5 py-2.5 text-xs font-semibold text-brand-burgundy">
                {gateError}
              </div>
            )}

            <button
              type="submit"
              disabled={gateSubmitting}
              className="hc-btn-burgundy w-full rounded-xl py-3 font-heading text-sm font-bold tracking-wide text-white disabled:opacity-60"
            >
              {gateSubmitting ? "Conectando..." : "Ingresar como Admin"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const selectedAdmission = selectedAdmissionId
    ? state.admissions.find((a) => a.id === selectedAdmissionId) ?? null
    : null;

  const dischargeAdmission = dischargeAdmissionId
    ? state.admissions.find((a) => a.id === dischargeAdmissionId) ?? null
    : null;

  const quickStayAdmission = quickStayAdmId
    ? state.admissions.find((a) => a.id === quickStayAdmId) ?? null
    : null;

  const activeUserLabel = activeOperator ? activeOperator.username : "ADMIN";
  const roleMeta = ROLE_META[activeRole];
  const canOpenAdminPanel =
    permissions.manage_users || permissions.manage_imaging_catalog || activeRole === "admin";
  const effectiveDefaultUser = activeOperator?.username || state.activeUser;

  return (
    <div className="hc-canvas flex min-h-screen flex-col pb-24 print:min-h-0 print:pb-0 md:pb-0">
      {/* Barra superior institucional Fundasen con gradiente clínico */}
      <header className="hc-grad-burgundy no-print sticky top-0 z-30 border-b-2 border-brand-gold text-white shadow-md">
        <div className="mx-auto flex w-full max-w-[1680px] items-center justify-between gap-2 px-4 py-2.5 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setActiveScreen("dashboard")}
            className="text-left transition duration-200 hover:opacity-95"
            aria-label="Ir al inicio de Fundasen"
          >
            <FundasenBrandMark variant="on-dark" compact />
          </button>

          {/* Navegación principal desktop filtrada por privilegios */}
          <nav
            aria-label="Módulos clínicos principales"
            className="hidden items-center gap-1 rounded-2xl bg-black/18 p-1 ring-1 ring-white/15 backdrop-blur-xs xl:flex"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveScreen(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-heading text-xs font-semibold transition-all duration-200 ${
                    active
                      ? "bg-linear-to-b from-white to-brand-gold-soft/70 text-brand-burgundy shadow-sm"
                      : "text-white/90 hover:bg-white/14 hover:text-white"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 transition-colors ${active ? "text-brand-gold-dark" : "text-brand-gold-soft"}`}
                  />
                  <span>{item.shortLabel}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                        active
                          ? "bg-brand-burgundy text-white"
                          : "bg-brand-gold text-brand-burgundy"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Selector de Usuario/Rol + Admin + Reloj + Refrescar */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRoleSwitcherOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/12 px-2.5 py-1 text-[11px] font-bold text-white shadow-2xs transition duration-200 hover:bg-white/22"
              title="Cambiar usuario / rol en esta estación"
            >
              <UserCheck className="h-3.5 w-3.5 text-brand-gold" />
              <span className="rounded-md bg-black/25 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-brand-gold-soft">
                {roleMeta.shortLabel}
              </span>
              <span className="max-w-[90px] truncate uppercase">{activeUserLabel}</span>
            </button>

            {canOpenAdminPanel && (
              <button
                type="button"
                onClick={() => {
                  setAdminModalTab(permissions.manage_users ? "operators" : "imaging");
                  setAuthModalOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-brand-gold/60 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition duration-200 hover:bg-white/22"
              >
                {supabaseEnabled ? (
                  <Cloud className="h-3.5 w-3.5 text-brand-gold" />
                ) : (
                  <HardDrive className="h-3.5 w-3.5 text-brand-gold" />
                )}
                <span className="hidden sm:inline">Admin</span>
              </button>
            )}

            <span className="tabular-clock hidden items-center gap-1.5 rounded-full border border-brand-cyan/45 bg-linear-to-r from-brand-navy/60 to-brand-cyan/35 px-2.5 py-1 text-[11px] font-bold text-white shadow-2xs sm:inline-flex">
              <span className="hc-live-dot h-2 w-2 rounded-full bg-brand-cyan" />
              {formatTimeOnly(new Date(nowMs).toISOString())}
            </span>

            <button
              type="button"
              onClick={refreshData}
              aria-label={syncMode === "supabase" ? "Sincronizar desde Supabase" : "Restaurar datos demo"}
              title={syncMode === "supabase" ? "Sincronizar desde Supabase" : "Restaurar datos demo"}
              className="rounded-xl border border-white/20 bg-white/10 p-1.5 text-white/90 transition duration-200 hover:bg-white/22 hover:text-white active:scale-95"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Navegación intermedia para tablets/laptops (md..xl) */}
        <div className="hidden border-t border-white/10 bg-black/15 px-4 py-1.5 md:flex xl:hidden">
          <div className="mx-auto flex w-full max-w-[1680px] flex-wrap items-center justify-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveScreen(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 font-heading text-xs font-semibold transition duration-200 ${
                    active ? "bg-white text-brand-burgundy shadow-xs" : "text-white/85 hover:bg-white/12"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.shortLabel}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="rounded-full bg-brand-gold px-1.5 py-0.5 text-[9px] font-bold text-brand-burgundy">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Contenido de la pantalla activa con entrada suave */}
      <main
        className={`mx-auto w-full max-w-[1680px] flex-1 px-4 py-5 print:max-w-none print:p-0 sm:px-6 lg:px-8 ${
          dischargeAdmission ? "no-print" : ""
        }`}
      >
        <div key={activeScreen} className="hc-screen-enter">
        {activeScreen === "dashboard" && (
          <DashboardScreen
            rooms={state.rooms}
            beds={state.beds}
            activeAdmissionsByBed={activeAdmissionsByBed}
            nowMs={nowMs}
            pendingOrdersCount={pendingOrdersCount}
            canAdmitPatient={permissions.admit_patient}
            canCreateVoucher={permissions.create_voucher}
            canCreatePaymentOrder={permissions.create_payment_order}
            canManageRooms={permissions.manage_rooms}
            onSelectAdmission={(id) => setSelectedAdmissionId(id)}
            onOpenVoucherModal={(admissionId) =>
              setVoucherModal({ open: true, admissionId, kind: "stay", hours: 24, prefillOrder: null })
            }
            onOpenQuickStayPay={(admissionId) => setQuickStayAdmId(admissionId)}
            onPrintPendingStayA5={handlePrintPendingStayA5}
            onOpenPaymentOrders={() => setActiveScreen("ordenes")}
            onOpenAdmissionForBed={(bedId) => setAdmissionModal({ open: true, bedId })}
            onOpenFloorConfig={() => setFloorConfigOpen(true)}
          />
        )}

        {activeScreen === "ordenes" && (
          <PaymentOrdersScreen
            orders={state.paymentOrders}
            admissions={state.admissions}
            beds={state.beds}
            rooms={state.rooms}
            doctors={state.doctors}
            imagingTypes={state.imagingTypes}
            operators={state.operators}
            nowMs={nowMs}
            defaultUser={effectiveDefaultUser}
            nextReceiptSuggestion={nextReceiptSuggestion}
            canCreateOrder={permissions.create_payment_order}
            canCollectOrder={permissions.create_voucher}
            onCreateOrder={addPaymentOrder}
            onCollectInVoucherModal={(order) =>
              setVoucherModal({
                open: true,
                admissionId: order.admissionId ?? undefined,
                kind:
                  order.category === "stay" ||
                  order.category === "consumption" ||
                  order.category === "visit" ||
                  order.category === "imaging" ||
                  order.category === "mixed"
                    ? order.category
                    : "consumption",
                hours: order.hoursRequested || 24,
                prefillOrder: order,
              })
            }
            onOpenQuickStayPay={(admissionId) => setQuickStayAdmId(admissionId)}
            onPrintPendingStayA5={handlePrintPendingStayA5}
            onPrintA5={(data) => setA5SlipData(data)}
            onMarkOrderPaidDirect={markPaymentOrderPaid}
            onCancelOrder={cancelPaymentOrder}
          />
        )}

        {activeScreen === "consumos" && (
          <ConsumosScreen
            vouchers={state.vouchers}
            operators={state.operators}
            activeUser={effectiveDefaultUser}
            canCreateVoucher={permissions.create_voucher}
            canVoidVoucher={permissions.void_voucher}
            onChangeActiveUser={setActiveUser}
            onOpenVoucherModal={(admissionId, kind) =>
              setVoucherModal({
                open: true,
                admissionId,
                kind: kind ?? "consumption",
                prefillOrder: null,
              })
            }
            onPrintVoucherA5={(v) => setA5SlipData(buildVoucherA5Data(v))}
            onVoidVoucher={voidVoucher}
            onOpenPatientSheet={(id) => setSelectedAdmissionId(id)}
          />
        )}

        {activeScreen === "ingresos" && (
          <IngresoExcelScreen
            admissions={state.admissions}
            beds={state.beds}
            rooms={state.rooms}
            vouchers={state.vouchers}
            paymentOrders={state.paymentOrders}
            nowMs={nowMs}
            canAdmitPatient={permissions.admit_patient}
            onOpenAdmissionModal={() => setAdmissionModal({ open: true })}
            onSelectAdmission={(id) => setSelectedAdmissionId(id)}
            onOpenDischargeModal={(id) => setDischargeAdmissionId(id)}
          />
        )}

        {activeScreen === "holter" && (
          <HolterMapaScreen
            devices={state.monitoringDevices}
            bookings={state.deviceBookings}
            doctors={state.doctors}
            operators={state.operators}
            defaultUser={effectiveDefaultUser}
            canManageHolter={permissions.manage_holter}
            onAddDevice={addMonitoringDevice}
            onRemoveDevice={removeMonitoringDevice}
            onAddBooking={addDeviceBooking}
            onUpdateStatus={updateDeviceBookingStatus}
          />
        )}

        {activeScreen === "vacunas" && (
          <VaccinesScreen
            catalog={state.vaccineCatalog}
            assignments={state.vaccineAssignments}
            operators={state.operators}
            defaultUser={effectiveDefaultUser}
            canManageVaccines={permissions.manage_vaccines}
            onAddCatalogItem={addVaccineCatalogItem}
            onUpdateCatalogItem={updateVaccineCatalogItem}
            onRemoveCatalogItem={removeVaccineCatalogItem}
            onAddAssignment={addVaccineAssignment}
            onUpdateStatus={updateVaccineAssignmentStatus}
          />
        )}
        </div>
      </main>

      {/* Barra inferior móvil con efecto vidrio clínico */}
      <nav className="hc-glass-nav no-print fixed right-0 bottom-0 left-0 z-30 border-t-2 border-brand-gold/60 px-1.5 py-1.5 md:hidden">
        <div
          className="mx-auto grid max-w-lg gap-1"
          style={{ gridTemplateColumns: `repeat(${Math.max(1, navItems.length)}, minmax(0, 1fr))` }}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveScreen(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition-all duration-200 ${
                  active
                    ? "hc-grad-burgundy text-white shadow-sm"
                    : "text-slate-600 hover:bg-brand-navy-soft/70"
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? "text-brand-gold" : "text-brand-navy"}`} />
                <span className="truncate">{item.shortLabel}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute top-0.5 right-1 rounded-full bg-brand-gold px-1 text-[9px] font-bold text-brand-burgundy shadow-2xs">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast flotante institucional */}
      {toast && (
        <div className="hc-toast-in no-print fixed top-16 right-4 z-50 max-w-sm">
          <div
            className={`rounded-2xl border px-4 py-3 text-xs font-semibold shadow-lg backdrop-blur-xs ${
              toast.tone === "error"
                ? "hc-grad-burgundy-soft border-brand-burgundy-border text-brand-burgundy"
                : toast.tone === "warn"
                  ? "hc-grad-gold-soft border-brand-gold-border text-brand-gold-dark"
                  : "border-brand-cyan-border bg-white/95 text-brand-navy ring-1 ring-brand-cyan/30"
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}

      {/* Modales y Drawer */}
      <VoucherModal
        isOpen={voucherModal.open}
        admissions={state.admissions}
        beds={state.beds}
        rooms={state.rooms}
        doctors={state.doctors}
        imagingTypes={state.imagingTypes}
        operators={state.operators}
        preselectedAdmissionId={voucherModal.admissionId}
        prefillOrder={voucherModal.prefillOrder ?? null}
        initialKind={voucherModal.kind}
        initialHours={voucherModal.hours ?? 24}
        nextReceiptSuggestion={nextReceiptSuggestion}
        defaultUser={effectiveDefaultUser}
        default24hRate={state.default24hRate}
        defaultVisitFee={state.defaultVisitFee}
        nowMs={nowMs}
        canManageImagingCatalog={permissions.manage_imaging_catalog}
        onClose={() => setVoucherModal((prev) => ({ ...prev, open: false, prefillOrder: null }))}
        onSubmit={addVoucher}
        onOpenPrintA5={(data) => setA5SlipData(data)}
        onOpenAdminCatalog={() => {
          setAdminModalTab("imaging");
          setAuthModalOpen(true);
        }}
      />

      <MedicalSheetDrawer
        admission={selectedAdmission}
        beds={state.beds}
        rooms={state.rooms}
        doctors={state.doctors}
        vouchers={state.vouchers}
        paymentOrders={state.paymentOrders}
        nowMs={nowMs}
        canAdmitPatient={permissions.admit_patient}
        canCreateVoucher={permissions.create_voucher}
        canCreatePaymentOrder={permissions.create_payment_order}
        onClose={() => setSelectedAdmissionId(null)}
        onOpenVoucherModal={(admissionId, kind, hours) =>
          setVoucherModal({ open: true, admissionId, kind, hours: hours ?? 24, prefillOrder: null })
        }
        onOpenQuickStayPay={(admissionId) => setQuickStayAdmId(admissionId)}
        onPrintPendingStayA5={handlePrintPendingStayA5}
        onPrintVoucherA5={(v) => setA5SlipData(buildVoucherA5Data(v))}
        onOpenPaymentOrders={() => setActiveScreen("ordenes")}
        onUpdateMedicalSheet={updateMedicalSheet}
        onOpenDischargeModal={(id) => setDischargeAdmissionId(id)}
      />

      <QuickStayPayModal
        admission={quickStayAdmission}
        beds={state.beds}
        rooms={state.rooms}
        nowMs={nowMs}
        nextReceiptSuggestion={nextReceiptSuggestion}
        activeUserName={effectiveDefaultUser}
        onClose={() => setQuickStayAdmId(null)}
        onPayStay={addVoucher}
        onOpenPrintA5={(data) => setA5SlipData(data)}
      />

      <PaymentSlipA5Modal data={a5SlipData} onClose={() => setA5SlipData(null)} />

      <MedicalDischargeModal
        admission={dischargeAdmission}
        beds={state.beds}
        rooms={state.rooms}
        vouchers={state.vouchers}
        paymentOrders={state.paymentOrders}
        operators={state.operators}
        nowMs={nowMs}
        defaultUser={effectiveDefaultUser}
        canCreateVoucher={permissions.create_voucher}
        onClose={() => setDischargeAdmissionId(null)}
        onConfirmDischarge={dischargePatient}
        onOpenQuickStayPay={(admissionId) => setQuickStayAdmId(admissionId)}
        onPrintPendingStayA5={handlePrintPendingStayA5}
        onPrintOrderA5={(order) => setA5SlipData(buildPaymentOrderA5Data(order))}
        onGoToPaymentOrders={() => setActiveScreen("ordenes")}
      />

      <AdmissionModal
        isOpen={admissionModal.open && permissions.admit_patient}
        rooms={state.rooms}
        beds={state.beds}
        doctors={state.doctors}
        operators={state.operators}
        activeAdmissionsByBed={activeAdmissionsByBed}
        preselectedBedId={admissionModal.bedId}
        nextReceiptSuggestion={nextReceiptSuggestion}
        defaultUser={effectiveDefaultUser}
        default24hRate={state.default24hRate}
        onClose={() => setAdmissionModal({ open: false })}
        onSubmit={(input) => {
          const newId = admitPatient(input);
          setActiveScreen("dashboard");
          setSelectedAdmissionId(newId);
        }}
        onAddBedToRoom={addBedToRoom}
        onOpenFloorConfig={() => {
          if (permissions.manage_rooms) setFloorConfigOpen(true);
        }}
      />

      <FloorPlanConfigModal
        isOpen={floorConfigOpen && permissions.manage_rooms}
        rooms={state.rooms}
        beds={state.beds}
        default24hRate={state.default24hRate}
        activeAdmissionsByBed={activeAdmissionsByBed}
        onClose={() => setFloorConfigOpen(false)}
        onAddRoom={addRoom}
        onRenameRoom={renameRoom}
        onUpdateRoomRate={updateRoomRate}
        onAddBedToRoom={addBedToRoom}
        onRenameBed={renameBed}
        onRemoveBed={removeBed}
        onRemoveRoom={removeRoom}
      />

      <SupabaseAuthModal
        isOpen={authModalOpen}
        initialTab={adminModalTab}
        authUser={authUser}
        imagingTypes={state.imagingTypes}
        operators={state.operators}
        canManageImaging={permissions.manage_imaging_catalog}
        canManageUsers={permissions.manage_users}
        onClose={() => setAuthModalOpen(false)}
        onAuth={signInWithSupabase}
        onSignOut={signOutSupabase}
        onAddImagingType={addImagingType}
        onUpdateImagingType={updateImagingType}
        onRemoveImagingType={removeImagingType}
        onAddOperator={addOperator}
        onUpdateOperator={updateOperator}
        onRemoveOperator={removeOperator}
      />

      <RoleSwitcherModal
        isOpen={roleSwitcherOpen}
        operators={state.operators}
        activeOperator={activeOperator}
        onClose={() => setRoleSwitcherOpen(false)}
        onSelectOperator={selectActiveOperator}
      />
    </div>
  );
}
