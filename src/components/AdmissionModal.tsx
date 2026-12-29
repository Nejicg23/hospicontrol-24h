"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BedDouble,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileBadge,
  Plus,
  Stethoscope,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import type {
  Admission,
  Bed,
  Doctor,
  NewAdmissionInput,
  Operator,
  Room,
} from "@/types/hospital";
import {
  formatDateTimeShort,
  getCurrentShift,
  getElapsedStay,
  HOUR_MS,
  toLocalDateTimeInputValue,
} from "@/lib/time";
import { OperatorSelect } from "@/components/OperatorSelect";

interface AdmissionModalProps {
  isOpen: boolean;
  rooms: Room[];
  beds: Bed[];
  doctors: Doctor[];
  operators: Operator[];
  activeAdmissionsByBed: Map<string, Admission>;
  preselectedBedId?: string;
  nextReceiptSuggestion: string;
  defaultUser: string;
  default24hRate: number;
  onClose: () => void;
  onSubmit: (input: NewAdmissionInput) => void;
  onAddBedToRoom: (roomId: string) => string | null;
  onOpenFloorConfig: () => void;
}

type StayPresetMode = "0" | "12" | "24" | "48" | "manual";

const DEFAULT_ADMITTING_DOCTOR_FEE = 30;
const DEFAULT_ATTENDING_DOCTOR_FEE = 50;

export function AdmissionModal({
  isOpen,
  rooms,
  beds,
  doctors,
  operators,
  activeAdmissionsByBed,
  preselectedBedId,
  nextReceiptSuggestion,
  defaultUser,
  default24hRate,
  onClose,
  onSubmit,
  onAddBedToRoom,
  onOpenFloorConfig,
}: AdmissionModalProps) {
  const orderedRooms = useMemo(
    () =>
      [...rooms].sort((a, b) => {
        if (a.wing !== b.wing) return a.wing === "left" ? -1 : 1;
        return a.displayOrder - b.displayOrder;
      }),
    [rooms]
  );

  const bedsByRoom = useMemo(() => {
    const map = new Map<string, Bed[]>();
    for (const b of beds) {
      if (!b.isActive) continue;
      const list = map.get(b.roomId) ?? [];
      list.push(b);
      map.set(b.roomId, list);
    }
    return map;
  }, [beds]);

  const freeBeds = useMemo(
    () => beds.filter((b) => b.isActive && !activeAdmissionsByBed.has(b.id)),
    [beds, activeAdmissionsByBed]
  );

  // 1. Datos del Paciente (nombre, quien factura, familiar, identificación, diagnóstico)
  const [patientName, setPatientName] = useState("");
  const [sameClientAsPatient, setSameClientAsPatient] = useState(true);
  const [billingClientName, setBillingClientName] = useState("");
  const [emergencyContactName, setEmergencyContactName] = useState("");
  const [emergencyContactPhone, setEmergencyContactPhone] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [medicalRecordNumber, setMedicalRecordNumber] = useState("");
  const [age, setAge] = useState("");
  const [sex, setSex] = useState<"M" | "F" | "Otro">("M");
  const [bloodType, setBloodType] = useState("O+");
  const [diagnosis, setDiagnosis] = useState("");

  // 2. Asignación de Habitación, Cama, Hora Manual y Estancia
  const [selectedRoomId, setSelectedRoomId] = useState("");
  const [bedId, setBedId] = useState("");
  const [admittedAtInput, setAdmittedAtInput] = useState("");
  const [stayMode, setStayMode] = useState<StayPresetMode>("24");
  const [manualHours, setManualHours] = useState("18");
  const [initialReceiptNumber, setInitialReceiptNumber] = useState(nextReceiptSuggestion);
  const [initialAmount, setInitialAmount] = useState(String(default24hRate));

  // 3. Ingresos de los Médicos (con checks: $30 ingreso, $50 tratante)
  const [billAdmittingDoctor, setBillAdmittingDoctor] = useState(false);
  const [admittingDoctor, setAdmittingDoctor] = useState("");
  const [admittingDoctorReceipt, setAdmittingDoctorReceipt] = useState("");
  const [admittingDoctorFee, setAdmittingDoctorFee] = useState(String(DEFAULT_ADMITTING_DOCTOR_FEE));

  const [billAttendingDoctor, setBillAttendingDoctor] = useState(false);
  const [attendingDoctor, setAttendingDoctor] = useState("");
  const [attendingDoctorReceipt, setAttendingDoctorReceipt] = useState("");
  const [attendingDoctorFee, setAttendingDoctorFee] = useState(String(DEFAULT_ATTENDING_DOCTOR_FEE));

  // 4. Usuario operador (diminutivo)
  const [operatorName, setOperatorName] = useState("");
  const wasOpenRef = useRef(false);

  const computeAmountForMode = (mode: StayPresetMode, rate24: number, customHrs = manualHours) => {
    if (mode === "0") return "0";
    if (mode === "12") return String(Number((rate24 / 2).toFixed(2)));
    if (mode === "24") return String(Number(rate24.toFixed(2)));
    if (mode === "48") return String(Number((rate24 * 2).toFixed(2)));
    const h = Math.max(0, Number(customHrs) || 0);
    return String(Number(((rate24 / 24) * h).toFixed(2)));
  };

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const chosenBed =
      preselectedBedId && freeBeds.some((b) => b.id === preselectedBedId)
        ? freeBeds.find((b) => b.id === preselectedBedId)
        : freeBeds[0];
    const initialRoomId = chosenBed?.roomId ?? orderedRooms[0]?.id ?? "";
    const initialRoom = orderedRooms.find((r) => r.id === initialRoomId);
    const roomRate = initialRoom?.rate24h ?? default24hRate;

    setPatientName("");
    setSameClientAsPatient(true);
    setBillingClientName("");
    setEmergencyContactName("");
    setEmergencyContactPhone("");
    setDocumentId("");
    setMedicalRecordNumber("");
    setAge("");
    setSex("M");
    setBloodType("O+");
    setDiagnosis("");

    setBedId(chosenBed?.id ?? "");
    setSelectedRoomId(initialRoomId);
    setAdmittedAtInput(toLocalDateTimeInputValue(new Date()));
    setStayMode("24");
    setManualHours("18");
    setInitialReceiptNumber(nextReceiptSuggestion);
    setInitialAmount(String(Number(roomRate.toFixed(2))));

    setBillAdmittingDoctor(false);
    setAdmittingDoctor("");
    setAdmittingDoctorReceipt(`${nextReceiptSuggestion}-MI`);
    setAdmittingDoctorFee(String(DEFAULT_ADMITTING_DOCTOR_FEE));

    setBillAttendingDoctor(false);
    setAttendingDoctor("");
    setAttendingDoctorReceipt(`${nextReceiptSuggestion}-MT`);
    setAttendingDoctorFee(String(DEFAULT_ATTENDING_DOCTOR_FEE));

    setOperatorName(defaultUser || "");
  }, [
    isOpen,
    preselectedBedId,
    freeBeds,
    orderedRooms,
    nextReceiptSuggestion,
    default24hRate,
    defaultUser,
  ]);

  if (!isOpen) return null;

  const selectedRoom = orderedRooms.find((r) => r.id === selectedRoomId);
  const activeRoomRate24h = selectedRoom?.rate24h ?? default24hRate;
  const currentRoomBeds = bedsByRoom.get(selectedRoomId) ?? [];
  const currentRoomFreeBeds = currentRoomBeds.filter((b) => !activeAdmissionsByBed.has(b.id));

  const effectiveHours =
    stayMode === "manual" ? Math.max(0, Number(manualHours) || 0) : Number(stayMode);

  const parsedAdmittedMs = admittedAtInput ? new Date(admittedAtInput).getTime() : Date.now();
  const safeAdmittedIso = !Number.isNaN(parsedAdmittedMs)
    ? new Date(parsedAdmittedMs).toISOString()
    : new Date().toISOString();
  const elapsedPreview = getElapsedStay(safeAdmittedIso, Date.now());
  const previewExpirationIso =
    !Number.isNaN(parsedAdmittedMs) && effectiveHours > 0
      ? new Date(parsedAdmittedMs + effectiveHours * HOUR_MS).toISOString()
      : null;

  const handleSelectRoom = (roomId: string) => {
    setSelectedRoomId(roomId);
    const roomBeds = bedsByRoom.get(roomId) ?? [];
    const firstFree = roomBeds.find((b) => !activeAdmissionsByBed.has(b.id));
    setBedId(firstFree?.id ?? "");
    const targetRoom = orderedRooms.find((r) => r.id === roomId);
    const nextRate = targetRoom?.rate24h ?? default24hRate;
    setInitialAmount(computeAmountForMode(stayMode, nextRate));
  };

  const handleQuickAddBedInRoom = () => {
    if (!selectedRoomId) return;
    const createdId = onAddBedToRoom(selectedRoomId);
    if (createdId) setBedId(createdId);
  };

  const handleStayModeChange = (mode: StayPresetMode) => {
    setStayMode(mode);
    setInitialAmount(computeAmountForMode(mode, activeRoomRate24h));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bedId || !patientName.trim() || !diagnosis.trim() || !operatorName.trim()) return;

    const admittedAtIso =
      admittedAtInput && !Number.isNaN(new Date(admittedAtInput).getTime())
        ? new Date(admittedAtInput).toISOString()
        : new Date().toISOString();

    const resolvedClient = sameClientAsPatient
      ? patientName.trim()
      : billingClientName.trim() || patientName.trim();

    onSubmit({
      bedId,
      patientName,
      billingClientName: resolvedClient,
      documentId,
      medicalRecordNumber,
      age: age ? Number(age) : null,
      sex,
      bloodType,
      diagnosis,
      emergencyContactName,
      emergencyContactPhone,
      admittedAtIso,
      initialHours: effectiveHours,
      initialReceiptNumber,
      initialAmount: Number(initialAmount) || 0,
      billAdmittingDoctor,
      admittingDoctor: billAdmittingDoctor ? admittingDoctor : "",
      admittingDoctorReceipt,
      admittingDoctorFee: Number(admittingDoctorFee) || 0,
      billAttendingDoctor,
      attendingDoctor: billAttendingDoctor ? attendingDoctor : "",
      attendingDoctorReceipt,
      attendingDoctorFee: Number(attendingDoctorFee) || 0,
      recordedByName: operatorName.trim().toUpperCase(),
      shift: getCurrentShift(),
    });
    onClose();
  };

  return (
    <div className="hc-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-xs sm:items-center sm:p-5 lg:p-6">
      <div className="hc-modal-in flex max-h-[95vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-brand-white shadow-2xl sm:rounded-3xl">
        <div className="hc-grad-burgundy flex items-center justify-between border-b-2 border-brand-gold px-6 py-4 text-white lg:px-7">
          <div className="flex items-center gap-3">
            <UserPlus className="h-6 w-6 text-brand-gold" />
            <div>
              <h3 className="font-heading text-base font-bold tracking-tight uppercase lg:text-lg">
                Nuevo Paciente — Ingreso Hospitalario
              </h3>
              <p className="text-xs text-white/80">
                1. Datos del paciente · 2. Asignación de habitación · 3. Ingreso de médicos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-white/80 hover:bg-white/15"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6 lg:p-7">
          <datalist id="doctors-catalog-list">
            {doctors.map((d) => (
              <option key={d.id} value={d.fullName} />
            ))}
          </datalist>

          {/* 1. DATOS DEL PACIENTE (Nombre, Facturación / Cliente, Familiar, Identificación, Diagnóstico) */}
          <div className="space-y-3 rounded-2xl border border-sky-100 bg-sky-50/40 p-4">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-sky-900">
              1. Datos del Paciente
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-12">
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  Nombre completo del paciente *
                </label>
                <input
                  type="text"
                  required
                  value={patientName}
                  onChange={(e) => {
                    setPatientName(e.target.value);
                    if (sameClientAsPatient) {
                      setBillingClientName(e.target.value);
                    }
                  }}
                  placeholder="Ej. María Fernanda López"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                />
              </div>

              {/* Nombre del que factura (CLIENTE) */}
              <div className="rounded-2xl border border-amber-200 bg-amber-50/75 p-3 sm:col-span-12">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-900">
                    <FileBadge className="h-4 w-4 text-amber-700" />
                    Nombre de quien factura (CLIENTE)
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-bold text-amber-900">
                    <input
                      type="checkbox"
                      checked={sameClientAsPatient}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSameClientAsPatient(checked);
                        if (checked) {
                          setBillingClientName(patientName);
                        }
                      }}
                      className="h-4 w-4 rounded accent-amber-600"
                    />
                    Mismo paciente
                  </label>
                </div>
                <input
                  type="text"
                  value={sameClientAsPatient ? patientName : billingClientName}
                  disabled={sameClientAsPatient}
                  onChange={(e) => setBillingClientName(e.target.value)}
                  placeholder={
                    sameClientAsPatient
                      ? "Por defecto se factura al mismo paciente"
                      : "Escribe el nombre de la persona o empresa que factura..."
                  }
                  className={`mt-2 w-full rounded-xl border px-3 py-2 text-sm font-bold ${
                    sameClientAsPatient
                      ? "border-amber-200 bg-white/70 text-slate-600"
                      : "border-amber-400 bg-white text-slate-900"
                  }`}
                />
              </div>

              {/* Familiar responsable y teléfono */}
              <div className="sm:col-span-6">
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  Familiar responsable
                </label>
                <input
                  type="text"
                  value={emergencyContactName}
                  onChange={(e) => setEmergencyContactName(e.target.value)}
                  placeholder="Nombre y parentesco"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-6">
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  Teléfono del familiar
                </label>
                <input
                  type="tel"
                  value={emergencyContactPhone}
                  onChange={(e) => setEmergencyContactPhone(e.target.value)}
                  placeholder="099..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>

              {/* Cédula, # Historia Clínica, Edad, Sexo, Sangre */}
              <div className="sm:col-span-4">
                <label className="mb-1 block text-xs font-bold text-slate-600">Cédula</label>
                <input
                  type="text"
                  value={documentId}
                  onChange={(e) => setDocumentId(e.target.value)}
                  placeholder="0912345678"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="mb-1 block text-xs font-bold text-slate-600"># Historia Clínica</label>
                <input
                  type="text"
                  value={medicalRecordNumber}
                  onChange={(e) => setMedicalRecordNumber(e.target.value)}
                  placeholder="HC-2026-001"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="mb-1 block text-xs font-bold text-slate-600">Edad</label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="42"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-6">
                <label className="mb-1 block text-xs font-bold text-slate-600">Sexo</label>
                <select
                  value={sex}
                  onChange={(e) => setSex(e.target.value as "M" | "F" | "Otro")}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="M">Masculino</option>
                  <option value="F">Femenino</option>
                  <option value="Otro">Otro</option>
                </select>
              </div>
              <div className="sm:col-span-6">
                <label className="mb-1 block text-xs font-bold text-slate-600">Tipo Sangre</label>
                <select
                  value={bloodType}
                  onChange={(e) => setBloodType(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
                >
                  {["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-", "Desconocido"].map((bt) => (
                    <option key={bt} value={bt}>
                      {bt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-12">
                <label className="mb-1 block text-xs font-bold text-slate-600">Diagnóstico de ingreso *</label>
                <input
                  type="text"
                  required
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  placeholder="Ej. Observación postquirúrgica / Hidratación IV"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                />
              </div>
            </div>
          </div>

          {/* 2. ASIGNACIÓN DE HABITACIÓN, CAMA, HORA MANUAL Y ESTANCIA */}
          <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                <BedDouble className="h-4 w-4 text-emerald-700" />
                2. Asignación de Habitación y Estancia
              </label>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFloorConfig();
                }}
                className="text-[11px] font-bold text-sky-700 hover:underline"
              >
                + Configurar habitaciones
              </button>
            </div>

            <div className="rounded-xl border border-sky-200 bg-white p-3">
              <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <CalendarClock className="h-3.5 w-3.5 text-sky-600" />
                Fecha y Hora de Ingreso (calcula la estancia desde este momento)
              </label>
              <input
                type="datetime-local"
                required
                value={admittedAtInput}
                onChange={(e) => setAdmittedAtInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900"
              />
              {elapsedPreview.totalMinutes >= 5 && (
                <p className="mt-1.5 text-[11px] font-bold text-sky-700">
                  Tiempo de estancia transcurrido desde el ingreso: {elapsedPreview.formattedLong}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {orderedRooms.map((room) => {
                const roomBeds = bedsByRoom.get(room.id) ?? [];
                const freeCount = roomBeds.filter((b) => !activeAdmissionsByBed.has(b.id)).length;
                const active = selectedRoomId === room.id;
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => handleSelectRoom(room.id)}
                    className={`rounded-xl border-2 p-2 text-left transition ${
                      active
                        ? "border-sky-400 bg-sky-100/70"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-extrabold text-slate-900">
                        {room.name}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          freeCount > 0
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {freeCount}/{roomBeds.length}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] font-extrabold text-emerald-700">
                      ${room.rate24h.toFixed(2)} / 24h
                    </p>
                  </button>
                );
              })}
            </div>

            {selectedRoomId && (
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-600">
                    Camas en {orderedRooms.find((r) => r.id === selectedRoomId)?.name}:
                  </span>
                  <button
                    type="button"
                    onClick={handleQuickAddBedInRoom}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-extrabold text-emerald-700 hover:bg-emerald-100"
                  >
                    <Plus className="h-3 w-3" />
                    Agregar cama aquí
                  </button>
                </div>

                {currentRoomFreeBeds.length === 0 ? (
                  <p className="text-xs font-medium text-amber-700">
                    Habitación llena. Selecciona otra o pulsa <strong>«+ Agregar cama aquí»</strong>.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {currentRoomBeds.map((bed) => {
                      const occupant = activeAdmissionsByBed.get(bed.id);
                      const isSelected = bedId === bed.id;
                      if (occupant) {
                        return (
                          <div
                            key={bed.id}
                            className="rounded-xl border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs text-slate-400"
                          >
                            {bed.code} · Ocupada
                          </div>
                        );
                      }
                      return (
                        <button
                          key={bed.id}
                          type="button"
                          onClick={() => setBedId(bed.id)}
                          className={`inline-flex items-center gap-1 rounded-xl border-2 px-3 py-1 text-xs font-extrabold transition ${
                            isSelected
                              ? "border-emerald-400 bg-emerald-200 text-emerald-950"
                              : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          }`}
                        >
                          {isSelected && <CheckCircle2 className="h-3.5 w-3.5" />}
                          <span>{bed.code}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Estancia inicial vinculada a la tarifa de la habitación */}
            <div className="rounded-xl border border-emerald-200 bg-white p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-900">
                  <Clock className="h-3.5 w-3.5 text-emerald-700" />
                  Estancia Inicial · Tarifa habitación: ${activeRoomRate24h.toFixed(2)}/24h
                </span>
                {previewExpirationIso && (
                  <span className="text-[11px] font-bold text-emerald-800">
                    Vence: {formatDateTimeShort(previewExpirationIso)}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                {[
                  { id: "0" as const, label: "Pendiente (0h)" },
                  { id: "12" as const, label: "Media (12h)" },
                  { id: "24" as const, label: "1 día (24h)" },
                  { id: "48" as const, label: "2 días (48h)" },
                  { id: "manual" as const, label: "Manual (hrs)" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleStayModeChange(opt.id)}
                    className={`rounded-xl border px-2 py-2 text-xs font-extrabold transition ${
                      stayMode === opt.id
                        ? "border-emerald-400 bg-emerald-200 text-emerald-950"
                        : "border-emerald-200 bg-emerald-50/40 text-emerald-900 hover:bg-emerald-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {stayMode === "manual" && (
                <div className="mt-2.5">
                  <label className="mb-1 block text-[11px] font-bold text-emerald-900">
                    Horas de estancia manual
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="720"
                    step="1"
                    value={manualHours}
                    onChange={(e) => {
                      setManualHours(e.target.value);
                      setInitialAmount(computeAmountForMode("manual", activeRoomRate24h, e.target.value));
                    }}
                    className="w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm font-extrabold"
                    placeholder="Ej. 6, 12, 18, 36..."
                  />
                </div>
              )}

              {effectiveHours > 0 && (
                <div className="mt-2.5 grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-emerald-900"># Comprobante Estancia</label>
                    <input
                      type="text"
                      value={initialReceiptNumber}
                      onChange={(e) => setInitialReceiptNumber(e.target.value)}
                      className="w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-emerald-900">Valor Estancia ($ USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={initialAmount}
                      onChange={(e) => setInitialAmount(e.target.value)}
                      className="w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm font-extrabold"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3. INGRESOS DE LOS MÉDICOS (con checks; se ocultan si no están marcados) */}
          <div className="space-y-3 rounded-2xl border border-violet-200 bg-violet-50/50 p-4">
            <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-violet-900">
              <Stethoscope className="h-4 w-4 text-violet-600" />
              3. Ingresos de los Médicos (alimenta ficha automáticamente)
            </h4>

            {/* Check 1: Médico de Ingreso ($30) */}
            <div className="rounded-2xl border border-violet-200 bg-white p-3.5">
              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                  <input
                    type="checkbox"
                    checked={billAdmittingDoctor}
                    onChange={(e) => setBillAdmittingDoctor(e.target.checked)}
                    className="h-4 w-4 rounded accent-violet-600"
                  />
                  Facturar Médico de Ingreso
                </span>
                <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-extrabold text-violet-800">
                  ${DEFAULT_ADMITTING_DOCTOR_FEE} por defecto
                </span>
              </label>

              {billAdmittingDoctor && (
                <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                    <div className="sm:col-span-6">
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">
                        Médico de Ingreso *
                      </label>
                      <input
                        type="text"
                        list="doctors-catalog-list"
                        required={billAdmittingDoctor}
                        value={admittingDoctor}
                        onChange={(e) => setAdmittingDoctor(e.target.value)}
                        placeholder="Escribe o elige de la BD..."
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-[11px] font-bold text-slate-600"># Comp.</label>
                      <input
                        type="text"
                        value={admittingDoctorReceipt}
                        onChange={(e) => setAdmittingDoctorReceipt(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-bold"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">Valor ($)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required={billAdmittingDoctor}
                        value={admittingDoctorFee}
                        onChange={(e) => setAdmittingDoctorFee(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-extrabold"
                      />
                    </div>
                  </div>
                  {doctors.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {doctors.slice(0, 6).map((doc) => (
                        <button
                          key={`adm-${doc.id}`}
                          type="button"
                          onClick={() => setAdmittingDoctor(doc.fullName)}
                          className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                        >
                          {doc.fullName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Check 2: Médico Tratante ($50) */}
            <div className="rounded-2xl border border-violet-200 bg-white p-3.5">
              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                  <input
                    type="checkbox"
                    checked={billAttendingDoctor}
                    onChange={(e) => setBillAttendingDoctor(e.target.checked)}
                    className="h-4 w-4 rounded accent-violet-600"
                  />
                  Facturar Médico Tratante
                </span>
                <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-extrabold text-violet-800">
                  ${DEFAULT_ATTENDING_DOCTOR_FEE} por defecto
                </span>
              </label>

              {billAttendingDoctor && (
                <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                    <div className="sm:col-span-6">
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">
                        Médico Tratante *
                      </label>
                      <input
                        type="text"
                        list="doctors-catalog-list"
                        required={billAttendingDoctor}
                        value={attendingDoctor}
                        onChange={(e) => setAttendingDoctor(e.target.value)}
                        placeholder="Escribe o elige de la BD..."
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-[11px] font-bold text-slate-600"># Comp.</label>
                      <input
                        type="text"
                        value={attendingDoctorReceipt}
                        onChange={(e) => setAttendingDoctorReceipt(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-bold"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">Valor ($)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required={billAttendingDoctor}
                        value={attendingDoctorFee}
                        onChange={(e) => setAttendingDoctorFee(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-extrabold"
                      />
                    </div>
                  </div>
                  {doctors.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {doctors.slice(0, 6).map((doc) => (
                        <button
                          key={`att-${doc.id}`}
                          type="button"
                          onClick={() => setAttendingDoctor(doc.fullName)}
                          className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                        >
                          {doc.fullName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 4. USUARIO QUE REGISTRA (catálogo por diminutivo) */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
            <h4 className="mb-2.5 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">
              <UserCheck className="h-4 w-4 text-sky-600" />
              4. Usuario de Ingreso
            </h4>
            <OperatorSelect
              operators={operators}
              value={operatorName}
              onChange={setOperatorName}
              label="Selecciona tu usuario *"
            />
          </div>

          <button
            type="submit"
            disabled={!bedId}
            className="w-full rounded-xl bg-brand-burgundy py-3.5 font-heading text-sm font-bold uppercase tracking-wide text-white shadow-xs transition hover:bg-brand-burgundy-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            {bedId ? "Confirmar Ingreso Hospitalario" : "Selecciona o agrega una cama disponible"}
          </button>
        </form>
      </div>
    </div>
  );
}
