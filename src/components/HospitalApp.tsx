"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  Cloud,
  FileSpreadsheet,
  HardDrive,
  HeartPulse,
  LayoutGrid,
  Lock,
  Mail,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Syringe,
} from "lucide-react";
import type { ScreenTab, VoucherKind } from "@/types/hospital";
import { useHospitalStore } from "@/hooks/useHospitalStore";
import { formatTimeOnly } from "@/lib/time";
import { DashboardScreen } from "@/components/DashboardScreen";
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

export function HospitalApp() {
  const {
    state,
    loading,
    nowMs,
    supabaseEnabled,
    authUser,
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
    removeBed,
    removeRoom,
    addImagingType,
    updateImagingType,
    removeImagingType,
    addOperator,
    removeOperator,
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
  }>({ open: false, kind: "stay", hours: 24 });
  const [admissionModal, setAdmissionModal] = useState<{ open: boolean; bedId?: string }>({
    open: false,
  });
  const [floorConfigOpen, setFloorConfigOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [adminModalTab, setAdminModalTab] = useState<AdminModalTab>("imaging");

  // Estado del acceso Admin inicial cuando Supabase está configurado sin sesión
  const [gateEmail, setGateEmail] = useState("");
  const [gatePassword, setGatePassword] = useState("");
  const [gateSubmitting, setGateSubmitting] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);

  // Registro del Service Worker PWA
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  // Pantalla de carga inicial mientras se verifica la sesión persistente en Supabase
  if (supabaseEnabled && loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-sky-50 via-rose-50/40 to-emerald-50 p-6 text-slate-800">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200">
          <Activity className="h-7 w-7 animate-pulse" />
        </div>
        <h1 className="mt-4 text-lg font-black tracking-tight text-slate-800">
          HospiControl <span className="text-emerald-600">24H</span>
        </h1>
        <p className="mt-1 text-xs text-slate-500">Conectando datos persistentes en Supabase...</p>
      </div>
    );
  }

  // Pantalla de Acceso Único Admin (garantiza que nunca se ingresen datos en modo demo temporal)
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
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-sky-50 via-rose-50/50 to-emerald-50 p-4">
        <div className="w-full max-w-md overflow-hidden rounded-3xl border border-sky-100 bg-white shadow-xl shadow-sky-100/80">
          <div className="border-b border-emerald-100 bg-gradient-to-r from-emerald-50 via-sky-50 to-indigo-50 px-6 py-6 text-center text-slate-800">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h1 className="mt-3 text-xl font-black tracking-tight">
              HospiControl <span className="text-emerald-600">24H</span>
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Acceso Único Admin · Persistencia real en Supabase
            </p>
          </div>

          <form onSubmit={handleGateSubmit} className="space-y-4 p-6">
            <p className="rounded-2xl border border-emerald-100 bg-emerald-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-900">
              Inicia sesión <strong>una sola vez</strong> con la cuenta Admin para mantener todos los pacientes, comprobantes y médicos sincronizados en cada visita.
            </p>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">Correo Admin</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={gateEmail}
                  onChange={(e) => setGateEmail(e.target.value)}
                  placeholder="admin@clinica.com"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-3 pl-9 text-sm font-medium text-slate-800 focus:border-sky-300 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">Contraseña</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={gatePassword}
                  onChange={(e) => setGatePassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-3 pl-9 text-sm text-slate-800 focus:border-sky-300 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {gateError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                {gateError}
              </div>
            )}

            <button
              type="submit"
              disabled={gateSubmitting}
              className="w-full rounded-2xl border border-emerald-300 bg-emerald-200 py-3 text-sm font-extrabold text-emerald-950 shadow-xs transition hover:bg-emerald-300/90 disabled:opacity-60"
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

  const navItems: { id: ScreenTab; label: string; shortLabel: string; icon: typeof LayoutGrid }[] = [
    { id: "dashboard", label: "1. Dashboard Principal", shortLabel: "Dashboard", icon: LayoutGrid },
    { id: "consumos", label: "2. Procedimientos / Ítems", shortLabel: "Proced./Ítems", icon: Receipt },
    { id: "ingresos", label: "3. Ingreso / Excel", shortLabel: "Excel / Alta", icon: FileSpreadsheet },
    { id: "holter", label: "4. Holter / MAPA", shortLabel: "Holter/MAPA", icon: HeartPulse },
    { id: "vacunas", label: "5. Vacunas", shortLabel: "Vacunas", icon: Syringe },
  ];

  return (
    <div className="min-h-screen pb-24 print:min-h-0 print:pb-0 md:pb-10">
      {/* Barra superior fija pastel compacta */}
      <header className="no-print sticky top-0 z-30 border-b border-sky-100 bg-white/95 text-slate-800 shadow-xs backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1680px] items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200">
              <Activity className="h-4 w-4" />
            </div>
            <h1 className="text-sm font-black tracking-tight text-slate-800">
              HospiControl <span className="text-emerald-600">24H</span>
            </h1>
          </div>

          {/* Navegación desktop (3 pantallas) */}
          <nav className="hidden items-center gap-1 rounded-xl bg-sky-50/90 p-0.5 ring-1 ring-sky-100 md:flex">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveScreen(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition ${
                    active
                      ? "bg-sky-200/80 text-sky-950 shadow-2xs"
                      : "text-slate-600 hover:bg-white/80 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>

          {/* Estado sincronización + reloj + refrescar */}
          <div className="flex items-center gap-1.5">
            {supabaseEnabled ? (
              <button
                type="button"
                onClick={() => {
                  setAdminModalTab("imaging");
                  setAuthModalOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 ring-1 ring-emerald-200 transition hover:bg-emerald-200/80"
              >
                <Cloud className="h-3 w-3" />
                <span>Admin</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAdminModalTab("imaging");
                  setAuthModalOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-slate-200"
                title="Abrir panel Admin"
              >
                <HardDrive className="h-3 w-3" />
                Admin Local
              </button>
            )}

            <span className="tabular-clock rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-extrabold text-indigo-700 ring-1 ring-indigo-100">
              {formatTimeOnly(new Date(nowMs).toISOString())}
            </span>

            <button
              type="button"
              onClick={refreshData}
              title={syncMode === "supabase" ? "Sincronizar desde Supabase" : "Restaurar datos demo"}
              className="rounded-lg bg-sky-50 p-1.5 text-slate-500 ring-1 ring-sky-100 transition hover:bg-sky-100 hover:text-sky-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Contenido de la pantalla activa (se oculta al imprimir si el modal de Alta Médica está abierto para evitar 2 copias) */}
      <main
        className={`mx-auto w-full max-w-[1680px] px-4 py-5 print:max-w-none print:p-0 sm:px-6 lg:px-8 ${
          dischargeAdmission ? "no-print" : ""
        }`}
      >
        {activeScreen === "dashboard" && (
          <DashboardScreen
            rooms={state.rooms}
            beds={state.beds}
            activeAdmissionsByBed={activeAdmissionsByBed}
            nowMs={nowMs}
            onSelectAdmission={(id) => setSelectedAdmissionId(id)}
            onOpenVoucherModal={(admissionId) =>
              setVoucherModal({ open: true, admissionId, kind: "stay", hours: 24 })
            }
            onOpenAdmissionForBed={(bedId) => setAdmissionModal({ open: true, bedId })}
            onOpenFloorConfig={() => setFloorConfigOpen(true)}
          />
        )}

        {activeScreen === "consumos" && (
          <ConsumosScreen
            vouchers={state.vouchers}
            operators={state.operators}
            activeUser={state.activeUser}
            onChangeActiveUser={setActiveUser}
            onOpenVoucherModal={(admissionId, kind) =>
              setVoucherModal({ open: true, admissionId, kind: kind ?? "consumption" })
            }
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
            nowMs={nowMs}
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
            defaultUser={state.activeUser}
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
            defaultUser={state.activeUser}
            onAddCatalogItem={addVaccineCatalogItem}
            onUpdateCatalogItem={updateVaccineCatalogItem}
            onRemoveCatalogItem={removeVaccineCatalogItem}
            onAddAssignment={addVaccineAssignment}
            onUpdateStatus={updateVaccineAssignmentStatus}
          />
        )}
      </main>

      {/* Barra inferior móvil (5 pantallas) */}
      <nav className="no-print fixed right-0 bottom-0 left-0 z-30 border-t border-sky-100 bg-white/95 px-1.5 py-1.5 backdrop-blur-md md:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveScreen(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-extrabold transition ${
                  active ? "bg-sky-200/80 text-sky-950" : "text-slate-500 hover:bg-sky-50"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="truncate">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast flotante pastel */}
      {toast && (
        <div className="no-print fixed top-14 right-4 z-50 max-w-sm">
          <div
            className={`rounded-2xl border px-4 py-3 text-xs font-extrabold shadow-lg ${
              toast.tone === "error"
                ? "border-rose-300 bg-rose-100 text-rose-900"
                : toast.tone === "warn"
                  ? "border-amber-300 bg-amber-100 text-amber-900"
                  : "border-emerald-300 bg-emerald-100 text-emerald-900"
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
        doctors={state.doctors}
        imagingTypes={state.imagingTypes}
        operators={state.operators}
        preselectedAdmissionId={voucherModal.admissionId}
        initialKind={voucherModal.kind}
        initialHours={voucherModal.hours ?? 24}
        nextReceiptSuggestion={nextReceiptSuggestion}
        defaultUser={state.activeUser}
        default24hRate={state.default24hRate}
        defaultVisitFee={state.defaultVisitFee}
        nowMs={nowMs}
        onClose={() => setVoucherModal((prev) => ({ ...prev, open: false }))}
        onSubmit={addVoucher}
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
        nowMs={nowMs}
        onClose={() => setSelectedAdmissionId(null)}
        onOpenVoucherModal={(admissionId, kind, hours) =>
          setVoucherModal({ open: true, admissionId, kind, hours: hours ?? 24 })
        }
        onUpdateMedicalSheet={updateMedicalSheet}
        onOpenDischargeModal={(id) => setDischargeAdmissionId(id)}
      />

      <MedicalDischargeModal
        admission={dischargeAdmission}
        beds={state.beds}
        rooms={state.rooms}
        vouchers={state.vouchers}
        operators={state.operators}
        defaultUser={state.activeUser}
        onClose={() => setDischargeAdmissionId(null)}
        onConfirmDischarge={dischargePatient}
      />

      <AdmissionModal
        isOpen={admissionModal.open}
        rooms={state.rooms}
        beds={state.beds}
        doctors={state.doctors}
        operators={state.operators}
        activeAdmissionsByBed={activeAdmissionsByBed}
        preselectedBedId={admissionModal.bedId}
        nextReceiptSuggestion={nextReceiptSuggestion}
        defaultUser={state.activeUser}
        default24hRate={state.default24hRate}
        onClose={() => setAdmissionModal({ open: false })}
        onSubmit={(input) => {
          const newId = admitPatient(input);
          setActiveScreen("dashboard");
          setSelectedAdmissionId(newId);
        }}
        onAddBedToRoom={addBedToRoom}
        onOpenFloorConfig={() => setFloorConfigOpen(true)}
      />

      <FloorPlanConfigModal
        isOpen={floorConfigOpen}
        rooms={state.rooms}
        beds={state.beds}
        default24hRate={state.default24hRate}
        activeAdmissionsByBed={activeAdmissionsByBed}
        onClose={() => setFloorConfigOpen(false)}
        onAddRoom={addRoom}
        onRenameRoom={renameRoom}
        onUpdateRoomRate={updateRoomRate}
        onAddBedToRoom={addBedToRoom}
        onRemoveBed={removeBed}
        onRemoveRoom={removeRoom}
      />

      <SupabaseAuthModal
        isOpen={authModalOpen}
        initialTab={adminModalTab}
        authUser={authUser}
        imagingTypes={state.imagingTypes}
        operators={state.operators}
        onClose={() => setAuthModalOpen(false)}
        onAuth={signInWithSupabase}
        onSignOut={signOutSupabase}
        onAddImagingType={addImagingType}
        onUpdateImagingType={updateImagingType}
        onRemoveImagingType={removeImagingType}
        onAddOperator={addOperator}
        onRemoveOperator={removeOperator}
      />
    </div>
  );
}
