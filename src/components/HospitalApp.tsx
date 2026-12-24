"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  CalendarCheck,
  Cloud,
  FileSpreadsheet,
  FileText,
  HardDrive,
  HeartPulse,
  LayoutGrid,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Syringe,
} from "lucide-react";
import type { ScreenTab, VoucherKind } from "@/types/hospital";
import { useHospitalStore } from "@/hooks/useHospitalStore";
import { formatTimeOnly } from "@/lib/time";
import { FundasenBrandMark } from "@/components/FundasenBrandMark";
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

  // Pantalla de carga inicial luminosa
  if (supabaseEnabled && loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-brand-white p-6 text-slate-800">
        <div className="rounded-3xl border border-brand-gold-border bg-brand-neutral/70 px-10 py-8 text-center shadow-sm">
          <div className="mx-auto flex justify-center">
            <FundasenBrandMark variant="on-light" />
          </div>
          <p className="mt-4 font-accent text-xs tracking-wider text-brand-burgundy uppercase">
            TU SALUD NOS IMPORTA
          </p>
          <p className="mt-2 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Activity className="h-4 w-4 animate-pulse text-brand-cyan" />
            Conectando sistema clínico con Supabase...
          </p>
        </div>
      </div>
    );
  }

  // Pantalla de Acceso Único Admin con identidad Fundasen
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
      <div className="flex min-h-screen flex-col items-center justify-center bg-brand-neutral p-4 sm:p-6">
        <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-brand-white shadow-lg">
          <div className="border-b-4 border-brand-gold bg-brand-burgundy px-6 py-7 text-white">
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
            <p className="rounded-2xl border border-brand-navy-border bg-brand-navy-soft px-4 py-3 text-xs leading-relaxed text-brand-navy">
              Inicia sesión <strong>una sola vez</strong> con la cuenta institucional para gestionar hospitalización 24/7, agendamiento virtual, vacunación e imagenología de forma segura.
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
                  className="w-full rounded-xl border border-slate-300 bg-brand-white py-2.5 pr-3 pl-10 text-sm text-slate-800 transition focus:border-brand-navy focus:ring-2 focus:ring-brand-cyan/20 focus:outline-none"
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
                  className="w-full rounded-xl border border-slate-300 bg-brand-white py-2.5 pr-3 pl-10 text-sm text-slate-800 transition focus:border-brand-navy focus:ring-2 focus:ring-brand-cyan/20 focus:outline-none"
                />
              </div>
            </div>

            {gateError && (
              <div className="rounded-xl border border-brand-burgundy-border bg-brand-burgundy-soft px-3.5 py-2.5 text-xs font-semibold text-brand-burgundy">
                {gateError}
              </div>
            )}

            <button
              type="submit"
              disabled={gateSubmitting}
              className="w-full rounded-xl bg-brand-burgundy py-3 font-heading text-sm font-bold tracking-wide text-white shadow-xs transition hover:bg-brand-burgundy-dark disabled:opacity-60"
            >
              {gateSubmitting ? "Conectando..." : "Ingresar al Sistema Clínico"}
            </button>

            <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1 font-semibold text-brand-navy">
                <ShieldCheck className="h-3.5 w-3.5 text-brand-gold" />
                Urgencias 24/7
              </span>
              <a
                href="tel:+59345120200"
                className="inline-flex items-center gap-1 font-semibold text-brand-cyan hover:text-brand-navy hover:underline"
              >
                <Phone className="h-3.5 w-3.5" />
                Call Center (04) 5 120 200
              </a>
            </div>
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
    { id: "dashboard", label: "Hospitalización 24/7", shortLabel: "Hospitalización", icon: LayoutGrid },
    { id: "consumos", label: "Procedimientos e Imágenes", shortLabel: "Proced./Img.", icon: Receipt },
    { id: "ingresos", label: "Resultados y Excel", shortLabel: "Resultados", icon: FileSpreadsheet },
    { id: "holter", label: "Agendamiento Holter/MAPA", shortLabel: "Holter/MAPA", icon: HeartPulse },
    { id: "vacunas", label: "Vacunación", shortLabel: "Vacunación", icon: Syringe },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-brand-white pb-24 print:min-h-0 print:pb-0 md:pb-0">
      {/* Barra superior institucional Fundasen (Borgoña #6B1D1D + línea Dorada #C9A236) */}
      <header className="no-print sticky top-0 z-30 border-b-2 border-brand-gold bg-brand-burgundy text-white shadow-sm">
        <div className="mx-auto flex w-full max-w-[1680px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setActiveScreen("dashboard")}
            className="text-left transition hover:opacity-95"
            aria-label="Ir al inicio de Fundasen"
          >
            <FundasenBrandMark variant="on-dark" compact />
          </button>

          {/* Navegación principal desktop */}
          <nav
            aria-label="Módulos clínicos principales"
            className="hidden items-center gap-1 rounded-xl bg-black/15 p-1 ring-1 ring-white/15 lg:flex"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveScreen(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-heading text-xs font-semibold transition ${
                    active
                      ? "bg-white text-brand-burgundy shadow-xs"
                      : "text-white/90 hover:bg-white/12 hover:text-white"
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? "text-brand-gold-dark" : "text-brand-gold-soft"}`} />
                  <span>{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>

          {/* Estado sincronización + reloj + refrescar */}
          <div className="flex items-center gap-2">
            {supabaseEnabled ? (
              <button
                type="button"
                onClick={() => {
                  setAdminModalTab("imaging");
                  setAuthModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-brand-gold/60 bg-white/10 px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-white/20"
              >
                <Cloud className="h-3.5 w-3.5 text-brand-gold" />
                <span>Admin</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAdminModalTab("imaging");
                  setAuthModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
                title="Abrir panel Admin"
              >
                <HardDrive className="h-3.5 w-3.5 text-brand-gold" />
                Admin Local
              </button>
            )}

            <span className="tabular-clock inline-flex items-center gap-1.5 rounded-lg border border-brand-cyan/40 bg-brand-cyan/20 px-2.5 py-1 text-[11px] font-bold text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-cyan" />
              {formatTimeOnly(new Date(nowMs).toISOString())}
            </span>

            <button
              type="button"
              onClick={refreshData}
              title={syncMode === "supabase" ? "Sincronizar desde Supabase" : "Restaurar datos demo"}
              className="rounded-lg border border-white/20 bg-white/10 p-1.5 text-white/90 transition hover:bg-white/20 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Navegación intermedia para tablets (md..lg) */}
        <div className="hidden border-t border-white/10 bg-brand-burgundy-dark/80 px-4 py-1.5 md:flex lg:hidden">
          <div className="mx-auto flex w-full max-w-[1680px] items-center justify-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveScreen(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-heading text-xs font-semibold transition ${
                    active
                      ? "bg-white text-brand-burgundy"
                      : "text-white/85 hover:bg-white/10"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Franja institucional de accesos rápidos (Blanco/Gris Neutro + Cian Diagnóstico + Azul Marino Clínico) */}
      <div className="no-print border-b border-slate-200 bg-brand-neutral">
        <div className="mx-auto flex w-full max-w-[1680px] flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-accent font-normal tracking-wide text-brand-burgundy">
              TU SALUD NOS IMPORTA
            </span>
            <span className="hidden text-brand-gold sm:inline">•</span>
            <span className="hidden text-[11px] text-slate-500 sm:inline">
              Arquidiócesis de Guayaquil
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveScreen("holter")}
              className="inline-flex items-center gap-1.5 rounded-full bg-brand-burgundy px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-brand-burgundy-dark"
            >
              <CalendarCheck className="h-3 w-3 text-brand-gold" />
              Agendamiento Virtual
            </button>
            <button
              type="button"
              onClick={() => setActiveScreen("ingresos")}
              className="inline-flex items-center gap-1.5 rounded-full bg-brand-navy px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-brand-navy-dark"
            >
              <FileText className="h-3 w-3 text-brand-cyan-border" />
              Resultados Digitales
            </button>
            <button
              type="button"
              onClick={() => setActiveScreen("dashboard")}
              className="inline-flex items-center gap-1.5 rounded-full border border-brand-cyan-border bg-brand-cyan-soft px-3 py-1 text-[11px] font-semibold text-brand-navy transition hover:bg-brand-cyan hover:text-white"
            >
              <Activity className="h-3 w-3" />
              Urgencias 24/7
            </button>
            <a
              href="tel:+59345120200"
              className="inline-flex items-center gap-1 rounded-full border border-brand-gold-border bg-brand-white px-3 py-1 text-[11px] font-semibold text-brand-navy transition hover:border-brand-navy"
              title="Llamar al Call Center de Fundasen"
            >
              <Phone className="h-3 w-3 text-brand-gold-dark" />
              <span>(04) 5 120 200</span>
            </a>
            <a
              href="https://wa.me/59345120200"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full bg-brand-cyan px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-brand-cyan-dark"
              title="Contactar por WhatsApp"
            >
              <MessageCircle className="h-3 w-3" />
              <span className="hidden sm:inline">WhatsApp</span>
            </a>
          </div>
        </div>
      </div>

      {/* Contenido de la pantalla activa (amplio whitespace clínico) */}
      <main
        className={`mx-auto w-full max-w-[1680px] flex-1 px-4 py-6 print:max-w-none print:p-0 sm:px-6 lg:px-8 lg:py-8 ${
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

      {/* Pie institucional limpio */}
      <footer className="no-print mt-8 hidden border-t border-slate-200 bg-brand-neutral py-4 md:block">
        <div className="mx-auto flex w-full max-w-[1680px] flex-wrap items-center justify-between gap-3 px-6 text-xs text-slate-500 lg:px-8">
          <div className="flex items-center gap-2">
            <span className="font-heading font-bold text-brand-burgundy">Fundasen</span>
            <span className="text-brand-gold">•</span>
            <span>Centros Médicos – Hospital del Día · Arquidiócesis de Guayaquil</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="font-accent text-brand-burgundy">TU SALUD NOS IMPORTA</span>
            <a
              href="tel:+59345120200"
              className="font-semibold text-brand-navy hover:text-brand-cyan hover:underline"
            >
              Call Center: (04) 5 120 200
            </a>
          </div>
        </div>
      </footer>

      {/* Barra inferior móvil */}
      <nav className="no-print fixed right-0 bottom-0 left-0 z-30 border-t-2 border-brand-gold/60 bg-brand-white/95 px-1.5 py-1.5 shadow-lg backdrop-blur-md md:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveScreen(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
                  active
                    ? "bg-brand-burgundy text-white shadow-xs"
                    : "text-slate-600 hover:bg-brand-neutral"
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? "text-brand-gold" : "text-brand-navy"}`} />
                <span className="truncate">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast flotante institucional */}
      {toast && (
        <div className="no-print fixed top-16 right-4 z-50 max-w-sm">
          <div
            className={`rounded-2xl border px-4 py-3 text-xs font-semibold shadow-lg ${
              toast.tone === "error"
                ? "border-brand-burgundy-border bg-brand-burgundy-soft text-brand-burgundy"
                : toast.tone === "warn"
                  ? "border-brand-gold-border bg-brand-gold-soft text-brand-gold-dark"
                  : "border-brand-cyan-border bg-brand-white text-brand-navy ring-1 ring-brand-cyan/30"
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
