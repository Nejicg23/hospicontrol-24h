"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import type {
  Admission,
  Bed,
  BookingStatus,
  ClinicalNote,
  DeviceBooking,
  DeviceType,
  DischargeInput,
  DischargeReport,
  Doctor,
  HospitalState,
  ImagingType,
  MonitoringDevice,
  NewAdmissionInput,
  NewDeviceBookingInput,
  NewPaymentOrderInput,
  NewVaccineAssignmentInput,
  NewVoucherInput,
  Operator,
  PaymentOrder,
  Room,
  UserPermissions,
  UserRole,
  VaccineAssignment,
  VaccineCatalogItem,
  VaccineStatus,
  Voucher,
  WingSide,
} from "@/types/hospital";
import { createSeedState } from "@/lib/seed-data";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase";
import { normalizeRole, resolveOperatorPermissions } from "@/lib/permissions";
import {
  addStayHours,
  doDateRangesOverlap,
  getCurrentShift,
  HOUR_MS,
  STAY_BLOCK_HOURS,
} from "@/lib/time";

const STORAGE_KEY = "hospicontrol_24h_local_fallback_v5";
const SESSION_OPERATOR_KEY = "hospicontrol_active_operator_id_v1";

function createEmptyState(): HospitalState {
  const defaultRate = Number(process.env.NEXT_PUBLIC_DEFAULT_24H_RATE || 35);
  const defaultVisitFee = Number(process.env.NEXT_PUBLIC_DEFAULT_VISIT_FEE || 30);
  return {
    version: 1,
    doctors: [],
    imagingTypes: [],
    operators: [],
    monitoringDevices: [],
    deviceBookings: [],
    vaccineCatalog: [],
    vaccineAssignments: [],
    rooms: [],
    beds: [],
    admissions: [],
    vouchers: [],
    paymentOrders: [],
    notes: [],
    activeUser: "",
    activeShift: getCurrentShift(),
    default24hRate: Number.isFinite(defaultRate) && defaultRate > 0 ? defaultRate : 35,
    defaultVisitFee: Number.isFinite(defaultVisitFee) && defaultVisitFee > 0 ? defaultVisitFee : 30,
  };
}

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function useHospitalStore() {
  const supabaseEnabled = isSupabaseConfigured();
  const [state, setState] = useState<HospitalState>(() =>
    supabaseEnabled ? createEmptyState() : createSeedState()
  );
  const [loading, setLoading] = useState<boolean>(supabaseEnabled);
  const [hydrated, setHydrated] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [activeOperatorId, setActiveOperatorId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return window.sessionStorage.getItem(SESSION_OPERATOR_KEY);
    } catch {
      return null;
    }
  });
  const [syncMode, setSyncMode] = useState<"local" | "supabase">(
    supabaseEnabled ? "supabase" : "local"
  );
  const [toast, setToast] = useState<{ id: number; text: string; tone: "ok" | "warn" | "error" } | null>(null);

  const showToast = useCallback((text: string, tone: "ok" | "warn" | "error" = "ok") => {
    setToast({ id: Date.now(), text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Reloj en vivo cada 15s
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);

  const ensureStaffProfile = useCallback(async (userId: string) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    await supabase.from("staff_profiles").upsert(
      {
        user_id: userId,
        full_name: "Admin",
        role: "admin",
        is_active: true,
      },
      { onConflict: "user_id" }
    );
  }, []);

  const fetchFromSupabase = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return false;

    const [
      roomsRes,
      bedsRes,
      admRes,
      vchRes,
      notesRes,
      docRes,
      imgRes,
      opRes,
      devRes,
      bookRes,
      vacCatRes,
      vacAsgRes,
      payOrdRes,
    ] = await Promise.all([
      supabase.from("rooms").select("*").order("display_order", { ascending: true }),
      supabase.from("beds").select("*").order("display_order", { ascending: true }),
      supabase.from("admissions").select("*").order("admitted_at", { ascending: false }),
      supabase.from("vouchers").select("*").order("created_at", { ascending: false }),
      supabase.from("clinical_notes").select("*").order("created_at", { ascending: false }),
      supabase.from("doctors").select("*").order("full_name", { ascending: true }),
      supabase.from("imaging_types").select("*").order("name", { ascending: true }),
      supabase.from("operators").select("*").order("username", { ascending: true }),
      supabase.from("monitoring_devices").select("*").order("code", { ascending: true }),
      supabase
        .from("device_bookings")
        .select("*")
        .order("scheduled_date", { ascending: true })
        .order("scheduled_time", { ascending: true }),
      supabase.from("vaccine_catalog").select("*").order("name", { ascending: true }),
      supabase
        .from("vaccine_assignments")
        .select("*")
        .order("scheduled_date", { ascending: true })
        .order("scheduled_time", { ascending: true }),
      supabase.from("payment_orders").select("*").order("created_at", { ascending: false }),
    ]);

    const firstError =
      roomsRes.error ||
      bedsRes.error ||
      admRes.error ||
      vchRes.error ||
      notesRes.error ||
      docRes.error ||
      imgRes.error ||
      opRes.error ||
      devRes.error ||
      bookRes.error ||
      vacCatRes.error ||
      vacAsgRes.error ||
      payOrdRes.error;

    if (firstError) {
      showToast(`Error leyendo Supabase: ${firstError.message}`, "error");
      return false;
    }

    setSyncMode("supabase");
    setState((prev) => ({
      ...prev,
      doctors: (docRes.data ?? []).map((d) => ({
        id: d.id,
        fullName: d.full_name,
        specialty: d.specialty ?? "Medicina General",
        defaultVisitFee: Number(d.default_visit_fee ?? 30),
        createdAt: d.created_at,
      })),
      imagingTypes: (imgRes.data ?? []).map((it) => ({
        id: it.id,
        name: it.name,
        modality: it.modality ?? "OTROS",
        subcategory: it.subcategory ?? "",
        defaultPrice: Number(it.default_price ?? 0),
        isActive: it.is_active ?? true,
        createdAt: it.created_at,
      })),
      operators: (opRes.data ?? []).map((op) => ({
        id: op.id,
        tulaCode: op.tula_code ?? null,
        username: op.username,
        fullName: op.full_name ?? "",
        location: op.location ?? "",
        area: op.area ?? "",
        role: normalizeRole(op.role),
        permissions: op.permissions && typeof op.permissions === "object" ? op.permissions : {},
        accessPinHash: op.access_pin_hash ?? "",
        isActive: op.is_active ?? true,
        createdAt: op.created_at,
      })),
      monitoringDevices: (devRes.data ?? []).map((d) => ({
        id: d.id,
        code: d.code,
        name: d.name,
        deviceType: d.device_type,
        defaultPrice: Number(d.default_price ?? 50),
        isActive: d.is_active ?? true,
        createdAt: d.created_at,
      })),
      deviceBookings: (bookRes.data ?? []).map((b) => ({
        id: b.id,
        deviceId: b.device_id,
        deviceCode: b.device_code ?? "",
        deviceName: b.device_name ?? "",
        deviceType: b.device_type,
        patientName: b.patient_name,
        documentId: b.document_id ?? "",
        phone: b.phone ?? "",
        requestingDoctor: b.requesting_doctor ?? "",
        scheduledDate: b.scheduled_date,
        scheduledTime: b.scheduled_time ?? "08:00",
        returnDate: b.return_date,
        status: b.status,
        receiptNumber: b.receipt_number,
        amount: Number(b.amount ?? 0),
        recordedByName: b.recorded_by_name,
        notes: b.notes ?? "",
        createdAt: b.created_at,
      })),
      vaccineCatalog: (vacCatRes.data ?? []).map((v) => ({
        id: v.id,
        name: v.name,
        defaultDoses: Number(v.default_doses ?? 1),
        doseIntervalDays: Number(v.dose_interval_days ?? 30),
        doseIntervalsDays: Array.isArray(v.dose_intervals_days)
          ? v.dose_intervals_days.map((n: unknown) => Math.max(0, Number(n) || 0))
          : [],
        defaultPrice: Number(v.default_price ?? 0),
        isActive: v.is_active ?? true,
        createdAt: v.created_at,
      })),
      vaccineAssignments: (vacAsgRes.data ?? []).map((va) => ({
        id: va.id,
        vaccineId: va.vaccine_id,
        vaccineName: va.vaccine_name,
        patientName: va.patient_name,
        documentId: va.document_id ?? "",
        phone: va.phone ?? "",
        doseNumber: Number(va.dose_number ?? 1),
        totalDoses: Number(va.total_doses ?? 1),
        scheduledDate: va.scheduled_date,
        scheduledTime: va.scheduled_time ?? "09:00",
        nextDoseDate: va.next_dose_date ?? null,
        status: va.status,
        lotNumber: va.lot_number ?? "",
        receiptNumber: va.receipt_number,
        amount: Number(va.amount ?? 0),
        recordedByName: va.recorded_by_name,
        notes: va.notes ?? "",
        createdAt: va.created_at,
      })),
      rooms: (roomsRes.data ?? []).map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        wing: r.wing,
        displayOrder: r.display_order,
        rate24h: Number(r.rate_24h ?? prev.default24hRate ?? 35),
      })),
      beds: (bedsRes.data ?? []).map((b) => ({
        id: b.id,
        roomId: b.room_id,
        code: b.code,
        label: b.label,
        displayOrder: b.display_order,
        isActive: b.is_active,
      })),
      admissions: (admRes.data ?? []).map((a) => ({
        id: a.id,
        bedId: a.bed_id,
        status: a.status,
        patientName: a.patient_name,
        billingClientName: a.billing_client_name || a.patient_name,
        documentId: a.document_id ?? "",
        medicalRecordNumber: a.medical_record_number ?? "",
        age: a.age,
        sex: a.sex ?? "M",
        bloodType: a.blood_type ?? "O+",
        allergies: a.allergies ?? [],
        diagnosis: a.diagnosis,
        admittingDoctor: a.admitting_doctor || a.attending_doctor || "",
        attendingDoctor: a.attending_doctor,
        medications: a.medications ?? "",
        emergencyContactName: a.emergency_contact_name ?? "",
        emergencyContactPhone: a.emergency_contact_phone ?? "",
        vitals: a.vitals ?? { bp: "—", hr: "—", temp: "—", spo2: "—", updatedAt: a.updated_at },
        admittedAt: a.admitted_at,
        admittedByUser: a.admitted_by_user ?? "",
        paidUntil: a.paid_until,
        stayBlocksPaid: Number(a.stay_blocks_paid ?? 0),
        blockRate: Number(a.block_rate ?? 35),
        dischargedAt: a.discharged_at,
        dischargeReport: a.discharge_report ?? null,
      })),
      vouchers: (vchRes.data ?? []).map((v) => ({
        id: v.id,
        receiptNumber: v.receipt_number,
        admissionId: v.admission_id,
        patientName: v.patient_name,
        kind: v.kind,
        description: v.description,
        doctorName: v.doctor_name || undefined,
        items: Array.isArray(v.items) ? v.items : [],
        amount: Number(v.amount),
        hoursAdded: Number(v.hours_added ?? 0),
        recordedByName: v.recorded_by_name,
        shift: v.shift,
        voided: v.voided,
        createdAt: v.created_at,
      })),
      paymentOrders: (payOrdRes.data ?? []).map((po) => ({
        id: po.id,
        orderNumber: po.order_number,
        admissionId: po.admission_id ?? null,
        patientName: po.patient_name,
        bedCode: po.bed_code ?? "",
        category: po.category,
        description: po.description,
        items: Array.isArray(po.items) ? po.items : [],
        estimatedAmount: Number(po.estimated_amount ?? 0),
        hoursRequested: Number(po.hours_requested ?? 0),
        doctorName: po.doctor_name || undefined,
        priority: po.priority === "urgente" ? "urgente" : "normal",
        status: po.status,
        requestedByName: po.requested_by_name,
        paidByName: po.paid_by_name ?? "",
        receiptNumber: po.receipt_number ?? "",
        voucherId: po.voucher_id ?? null,
        notes: po.notes ?? "",
        paidAt: po.paid_at ?? null,
        createdAt: po.created_at,
      })),
      notes: (notesRes.data ?? []).map((n) => ({
        id: n.id,
        admissionId: n.admission_id,
        authorName: n.author_name,
        authorRole: n.author_role,
        note: n.note,
        createdAt: n.created_at,
      })),
    }));
    return true;
  }, [showToast]);

  // Hidratación inicial
  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      if (!supabaseEnabled) {
        try {
          const raw = window.localStorage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as HospitalState;
            if (parsed && parsed.version === 1 && Array.isArray(parsed.rooms) && !cancelled) {
              setState(parsed);
            }
          }
        } catch {
          // Conservar semilla en modo offline
        }
        if (!cancelled) {
          setHydrated(true);
          setLoading(false);
        }
        return;
      }

      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        const { data } = await supabase.auth.getUser();
        if (!cancelled) {
          if (data.user) {
            setAuthUser(data.user);
            await ensureStaffProfile(data.user.id);
            await fetchFromSupabase();
          } else {
            setAuthUser(null);
            setState(createEmptyState());
          }
        }
      }

      if (!cancelled) {
        setHydrated(true);
        setLoading(false);
      }
    }

    void hydrate();

    const supabase = supabaseEnabled ? getSupabaseBrowserClient() : null;
    const authSub = supabase?.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null;
      setAuthUser(user);
      if (user) {
        void (async () => {
          await ensureStaffProfile(user.id);
          await fetchFromSupabase();
          setLoading(false);
        })();
      } else if (supabaseEnabled) {
        setState(createEmptyState());
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      authSub?.data.subscription.unsubscribe();
    };
  }, [supabaseEnabled, ensureStaffProfile, fetchFromSupabase]);

  // Suscripción Realtime cuando Supabase está activo y autenticado
  useEffect(() => {
    if (!supabaseEnabled || !authUser) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    const channel = supabase
      .channel("hospicontrol-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "doctors" }, () => {
        void fetchFromSupabase();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "rooms" }, () => {
        void fetchFromSupabase();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "beds" }, () => {
        void fetchFromSupabase();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "admissions" }, () => {
        void fetchFromSupabase();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "vouchers" }, () => {
        void fetchFromSupabase();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "clinical_notes" }, () => {
        void fetchFromSupabase();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "imaging_types" }, () => {
        void fetchFromSupabase();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "operators" }, () => {
        void fetchFromSupabase();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "monitoring_devices" }, () => {
        void fetchFromSupabase();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "device_bookings" }, () => {
        void fetchFromSupabase();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "vaccine_catalog" }, () => {
        void fetchFromSupabase();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "vaccine_assignments" }, () => {
        void fetchFromSupabase();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "payment_orders" }, () => {
        void fetchFromSupabase();
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabaseEnabled, authUser, fetchFromSupabase]);

  // Persistencia local SOLO cuando no se usa Supabase
  useEffect(() => {
    if (!hydrated || supabaseEnabled) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignorar quota
    }
  }, [state, hydrated, supabaseEnabled]);

  const signInWithSupabase = useCallback(
    async (email: string, password: string) => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return { error: "Supabase no está configurado en .env.local." };

      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return { error: error.message };
      if (data.user) {
        setAuthUser(data.user);
        await ensureStaffProfile(data.user.id);
        await fetchFromSupabase();
        showToast("Sesión Admin conectada y sincronizada con Supabase", "ok");
      }
      return { error: null };
    },
    [ensureStaffProfile, fetchFromSupabase, showToast]
  );

  const signOutSupabase = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    setAuthUser(null);
    setState(createEmptyState());
    showToast("Sesión Admin cerrada", "warn");
  }, [showToast]);

  /** Alimenta automáticamente la masa de datos de médicos */
  const registerDoctorsIfNew = useCallback(
    async (names: { fullName: string; defaultVisitFee?: number }[]) => {
      const cleaned = names
        .map((n) => ({
          fullName: n.fullName.trim(),
          defaultVisitFee: n.defaultVisitFee ?? state.defaultVisitFee,
        }))
        .filter((n) => n.fullName.length >= 2);

      if (cleaned.length === 0) return;

      const existingLower = new Set(state.doctors.map((d) => d.fullName.toLowerCase()));
      const seenBatch = new Set<string>();
      const toCreate: Doctor[] = [];

      for (const item of cleaned) {
        const key = item.fullName.toLowerCase();
        if (existingLower.has(key) || seenBatch.has(key)) continue;
        seenBatch.add(key);
        toCreate.push({
          id: generateUuid(),
          fullName: item.fullName,
          specialty: "Medicina General",
          defaultVisitFee: item.defaultVisitFee,
          createdAt: new Date().toISOString(),
        });
      }

      if (toCreate.length === 0) return;

      setState((prev) => ({
        ...prev,
        doctors: [...prev.doctors, ...toCreate].sort((a, b) =>
          a.fullName.localeCompare(b.fullName, "es")
        ),
      }));

      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          const { error } = await sb.from("doctors").upsert(
            toCreate.map((d) => ({
              id: d.id,
              full_name: d.fullName,
              specialty: d.specialty,
              default_visit_fee: d.defaultVisitFee,
            })),
            { onConflict: "full_name", ignoreDuplicates: true }
          );
          if (error) showToast(`No se pudo guardar médico: ${error.message}`, "error");
        }
      }
    },
    [state.doctors, state.defaultVisitFee, supabaseEnabled, authUser, showToast]
  );

  const nextReceiptSuggestion = useMemo(() => {
    const nums = state.vouchers
      .map((v) => {
        const match = v.receiptNumber.match(/(\d+)$/);
        return match ? Number(match[1]) : 0;
      })
      .filter((n) => Number.isFinite(n));
    const maxNum = nums.length > 0 ? Math.max(...nums) : 0;
    return `001-${String(maxNum + 1).padStart(4, "0")}`;
  }, [state.vouchers]);

  const activeAdmissionsByBed = useMemo(() => {
    const map = new Map<string, Admission>();
    for (const adm of state.admissions) {
      if (adm.status === "active" && adm.bedId) {
        map.set(adm.bedId, adm);
      }
    }
    return map;
  }, [state.admissions]);

  const addVoucher = useCallback(
    (input: NewVoucherInput) => {
      const now = Date.now();
      const admission = state.admissions.find((a) => a.id === input.admissionId);
      if (!admission) return;

      const hoursAdded =
        input.kind === "stay" || input.kind === "mixed"
          ? Math.max(0, Number(input.hoursToAdd) || 0)
          : 0;
      const daysEquiv = Number((hoursAdded / STAY_BLOCK_HOURS).toFixed(2));
      const cleanDoctor = input.doctorName?.trim() || "";
      const operatorName = input.recordedByName.trim() || state.activeUser || "Admin";

      const newVoucher: Voucher = {
        id: generateUuid(),
        receiptNumber: input.receiptNumber.trim() || nextReceiptSuggestion,
        admissionId: admission.id,
        patientName: admission.patientName,
        kind: input.kind,
        description: input.description.trim(),
        doctorName: cleanDoctor || undefined,
        items: input.items && input.items.length > 0 ? input.items : undefined,
        amount: Number(input.amount.toFixed(2)),
        hoursAdded,
        recordedByName: operatorName,
        shift: input.shift,
        voided: false,
        createdAt: new Date(now).toISOString(),
      };

      const nextPaidUntil =
        hoursAdded > 0
          ? addStayHours(admission.paidUntil, hoursAdded, now)
          : admission.paidUntil;
      const nextBlocksPaid = Number((admission.stayBlocksPaid + daysEquiv).toFixed(2));

      const visitNote: ClinicalNote | null =
        input.kind === "visit"
          ? {
              id: generateUuid(),
              admissionId: admission.id,
              authorName: cleanDoctor || admission.attendingDoctor,
              authorRole: "Visita Médica",
              note: `Comprobante #${newVoucher.receiptNumber}: ${newVoucher.description} ($${newVoucher.amount.toFixed(2)}).`,
              createdAt: new Date(now).toISOString(),
            }
          : null;

      setState((prev) => ({
        ...prev,
        activeUser: operatorName,
        vouchers: [newVoucher, ...prev.vouchers],
        paymentOrders: input.paymentOrderId
          ? prev.paymentOrders.map((po) =>
              po.id === input.paymentOrderId
                ? {
                    ...po,
                    status: "pagada",
                    receiptNumber: newVoucher.receiptNumber,
                    paidByName: operatorName,
                    voucherId: newVoucher.id,
                    paidAt: new Date(now).toISOString(),
                  }
                : po
            )
          : prev.paymentOrders,
        notes: visitNote ? [visitNote, ...prev.notes] : prev.notes,
        admissions: prev.admissions.map((a) =>
          a.id === admission.id
            ? { ...a, paidUntil: nextPaidUntil, stayBlocksPaid: nextBlocksPaid }
            : a
        ),
      }));

      setNowMs(now);

      void (async () => {
        if (cleanDoctor) {
          await registerDoctorsIfNew([
            {
              fullName: cleanDoctor,
              defaultVisitFee: input.kind === "visit" ? input.amount : state.defaultVisitFee,
            },
          ]);
        }

        if (supabaseEnabled && authUser) {
          const sb = getSupabaseBrowserClient();
          if (sb) {
            const { error: vErr } = await sb.from("vouchers").insert({
              id: newVoucher.id,
              receipt_number: newVoucher.receiptNumber,
              admission_id: newVoucher.admissionId,
              patient_name: newVoucher.patientName,
              kind: newVoucher.kind,
              description: newVoucher.description,
              doctor_name: newVoucher.doctorName ?? "",
              items: newVoucher.items ?? [],
              amount: newVoucher.amount,
              hours_added: newVoucher.hoursAdded,
              recorded_by_name: newVoucher.recordedByName,
              recorded_by_user_id: authUser.id,
              shift: newVoucher.shift,
            });
            if (vErr) {
              showToast(`Error guardando comprobante en Supabase: ${vErr.message}`, "error");
              await fetchFromSupabase();
              return;
            }
            if (hoursAdded > 0) {
              const { error: aErr } = await sb
                .from("admissions")
                .update({
                  paid_until: nextPaidUntil,
                  stay_blocks_paid: nextBlocksPaid,
                })
                .eq("id", admission.id);
              if (aErr) {
                showToast(`Error actualizando reloj en Supabase: ${aErr.message}`, "error");
                await fetchFromSupabase();
                return;
              }
            }
            if (visitNote) {
              await sb.from("clinical_notes").insert({
                id: visitNote.id,
                admission_id: visitNote.admissionId,
                author_name: visitNote.authorName,
                author_role: visitNote.authorRole,
                note: visitNote.note,
                created_by: authUser.id,
              });
            }
            if (input.paymentOrderId) {
              await sb
                .from("payment_orders")
                .update({
                  status: "pagada",
                  receipt_number: newVoucher.receiptNumber,
                  paid_by_name: operatorName,
                  voucher_id: newVoucher.id,
                  paid_at: new Date(now).toISOString(),
                  updated_at: new Date(now).toISOString(),
                })
                .eq("id", input.paymentOrderId);
            }
          }
        }

        showToast(
          input.kind === "visit"
            ? `Visita médica #${newVoucher.receiptNumber} (${cleanDoctor || "Médico"}) guardada`
            : input.kind === "imaging"
              ? `Factura de Imagenología #${newVoucher.receiptNumber} guardada`
              : hoursAdded > 0
                ? `Comprobante #${newVoucher.receiptNumber} guardado (+${hoursAdded}h a ${admission.patientName})`
                : `Procedimiento / Ítem #${newVoucher.receiptNumber} guardado`,
          "ok"
        );
      })();
    },
    [
      state.admissions,
      state.activeUser,
      state.defaultVisitFee,
      nextReceiptSuggestion,
      registerDoctorsIfNew,
      supabaseEnabled,
      authUser,
      fetchFromSupabase,
      showToast,
    ]
  );

  const voidVoucher = useCallback(
    (voucherId: string) => {
      const target = state.vouchers.find((v) => v.id === voucherId);
      if (!target || target.voided) return;
      const adm = state.admissions.find((a) => a.id === target.admissionId);

      let nextPaidUntil = adm?.paidUntil;
      let nextBlocks = adm?.stayBlocksPaid ?? 0;
      if (adm && target.hoursAdded > 0) {
        const daysToRemove = target.hoursAdded / STAY_BLOCK_HOURS;
        nextPaidUntil = new Date(
          new Date(adm.paidUntil).getTime() - target.hoursAdded * HOUR_MS
        ).toISOString();
        nextBlocks = Math.max(0, Number((adm.stayBlocksPaid - daysToRemove).toFixed(2)));
      }

      setState((prev) => ({
        ...prev,
        vouchers: prev.vouchers.map((v) => (v.id === voucherId ? { ...v, voided: true } : v)),
        admissions:
          target.hoursAdded > 0 && nextPaidUntil
            ? prev.admissions.map((a) =>
                a.id === target.admissionId
                  ? { ...a, paidUntil: nextPaidUntil!, stayBlocksPaid: nextBlocks }
                  : a
              )
            : prev.admissions,
      }));

      void (async () => {
        if (supabaseEnabled && authUser) {
          const sb = getSupabaseBrowserClient();
          if (sb) {
            const { error } = await sb.from("vouchers").update({ voided: true }).eq("id", voucherId);
            if (error) {
              showToast(`Error anulando en Supabase: ${error.message}`, "error");
              await fetchFromSupabase();
              return;
            }
            if (adm && target.hoursAdded > 0 && nextPaidUntil) {
              await sb
                .from("admissions")
                .update({ paid_until: nextPaidUntil, stay_blocks_paid: nextBlocks })
                .eq("id", adm.id);
            }
          }
        }
        showToast(`Comprobante #${target.receiptNumber} anulado`, "warn");
      })();
    },
    [state.vouchers, state.admissions, supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const admitPatient = useCallback(
    (input: NewAdmissionInput) => {
      const now = Date.now();
      const parsedAdmittedMs = new Date(input.admittedAtIso).getTime();
      const admittedMs = Number.isNaN(parsedAdmittedMs) ? now : parsedAdmittedMs;
      const admittedIso = new Date(admittedMs).toISOString();

      const safeHours = Math.max(0, Number(input.initialHours) || 0);
      const paidUntil = new Date(admittedMs + safeHours * HOUR_MS).toISOString();
      const stayBlocksPaid = Number((safeHours / STAY_BLOCK_HOURS).toFixed(2));

      const admissionId = generateUuid();
      const operatorName = input.recordedByName.trim() || state.activeUser || "Admin";
      const admittingDoc = input.billAdmittingDoctor ? input.admittingDoctor.trim() : "";
      const attendingDoc = input.billAttendingDoctor ? input.attendingDoctor.trim() : "";

      const selectedBed = state.beds.find((b) => b.id === input.bedId);
      const selectedRoom = selectedBed
        ? state.rooms.find((r) => r.id === selectedBed.roomId)
        : undefined;
      const roomRate24h = selectedRoom?.rate24h ?? state.default24hRate;
      const cleanPatientName = input.patientName.trim();
      const cleanClientName = input.billingClientName.trim() || cleanPatientName;

      const newAdmission: Admission = {
        id: admissionId,
        bedId: input.bedId,
        status: "active",
        patientName: cleanPatientName,
        billingClientName: cleanClientName,
        documentId: input.documentId.trim(),
        medicalRecordNumber: input.medicalRecordNumber.trim(),
        age: input.age,
        sex: input.sex,
        bloodType: input.bloodType,
        allergies: [],
        diagnosis: input.diagnosis.trim(),
        admittingDoctor: admittingDoc || "Sin asignar",
        attendingDoctor: attendingDoc || admittingDoc || "Sin asignar",
        medications: "",
        emergencyContactName: input.emergencyContactName.trim(),
        emergencyContactPhone: input.emergencyContactPhone.trim(),
        vitals: {
          bp: "—",
          hr: "—",
          temp: "—",
          spo2: "—",
          updatedAt: new Date(now).toISOString(),
        },
        admittedAt: admittedIso,
        admittedByUser: operatorName,
        paidUntil,
        stayBlocksPaid,
        blockRate: roomRate24h,
      };

      const initialVouchers: Voucher[] = [];
      if (input.initialAmount > 0 || safeHours > 0) {
        const stayLabel =
          safeHours === 12
            ? "Media estancia (12h)"
            : safeHours === 24
              ? "Estancia completa (24h)"
              : safeHours === 48
                ? "Estancia 2 días (48h)"
                : `Estancia (${safeHours}h)`;

        initialVouchers.push({
          id: generateUuid(),
          receiptNumber: input.initialReceiptNumber.trim() || nextReceiptSuggestion,
          admissionId,
          patientName: newAdmission.patientName,
          kind: "stay",
          description: `Ingreso hospitalario — ${stayLabel}`,
          amount: Number(input.initialAmount.toFixed(2)),
          hoursAdded: safeHours,
          recordedByName: operatorName,
          shift: input.shift,
          voided: false,
          createdAt: new Date(now).toISOString(),
        });
      }

      if (input.billAdmittingDoctor && admittingDoc) {
        initialVouchers.push({
          id: generateUuid(),
          receiptNumber: input.admittingDoctorReceipt.trim() || `${nextReceiptSuggestion}-MI`,
          admissionId,
          patientName: newAdmission.patientName,
          kind: "visit",
          description: "Honorario Médico de Ingreso",
          doctorName: admittingDoc,
          amount: Number((Number(input.admittingDoctorFee) || 0).toFixed(2)),
          hoursAdded: 0,
          recordedByName: operatorName,
          shift: input.shift,
          voided: false,
          createdAt: new Date(now + 1000).toISOString(),
        });
      }

      if (input.billAttendingDoctor && attendingDoc) {
        initialVouchers.push({
          id: generateUuid(),
          receiptNumber: input.attendingDoctorReceipt.trim() || `${nextReceiptSuggestion}-MT`,
          admissionId,
          patientName: newAdmission.patientName,
          kind: "visit",
          description: "Honorario Médico Tratante",
          doctorName: attendingDoc,
          amount: Number((Number(input.attendingDoctorFee) || 0).toFixed(2)),
          hoursAdded: 0,
          recordedByName: operatorName,
          shift: input.shift,
          voided: false,
          createdAt: new Date(now + 2000).toISOString(),
        });
      }

      const initialNote: ClinicalNote = {
        id: generateUuid(),
        admissionId,
        authorName: operatorName,
        authorRole: "Admisión",
        note: `Ingreso hospitalario (${safeHours}h). Dx: ${newAdmission.diagnosis}.${admittingDoc ? ` Médico ingreso: ${admittingDoc}.` : ""}${attendingDoc ? ` Médico tratante: ${attendingDoc}.` : ""}`,
        createdAt: new Date(now).toISOString(),
      };

      setState((prev) => ({
        ...prev,
        activeUser: operatorName,
        admissions: [newAdmission, ...prev.admissions],
        vouchers: [...initialVouchers, ...prev.vouchers],
        notes: [initialNote, ...prev.notes],
      }));
      setNowMs(now);

      void (async () => {
        const docsToRegister: { fullName: string; defaultVisitFee?: number }[] = [];
        if (admittingDoc) docsToRegister.push({ fullName: admittingDoc, defaultVisitFee: input.admittingDoctorFee });
        if (attendingDoc) docsToRegister.push({ fullName: attendingDoc, defaultVisitFee: input.attendingDoctorFee });
        if (docsToRegister.length > 0) await registerDoctorsIfNew(docsToRegister);

        if (supabaseEnabled && authUser) {
          const sb = getSupabaseBrowserClient();
          if (sb) {
            const { error: admErr } = await sb.from("admissions").insert({
              id: newAdmission.id,
              bed_id: newAdmission.bedId,
              status: newAdmission.status,
              patient_name: newAdmission.patientName,
              billing_client_name: newAdmission.billingClientName,
              document_id: newAdmission.documentId,
              medical_record_number: newAdmission.medicalRecordNumber,
              age: newAdmission.age,
              sex: newAdmission.sex,
              blood_type: newAdmission.bloodType,
              allergies: newAdmission.allergies,
              diagnosis: newAdmission.diagnosis,
              admitting_doctor: newAdmission.admittingDoctor,
              attending_doctor: newAdmission.attendingDoctor,
              medications: newAdmission.medications,
              emergency_contact_name: newAdmission.emergencyContactName,
              emergency_contact_phone: newAdmission.emergencyContactPhone,
              vitals: newAdmission.vitals,
              admitted_at: newAdmission.admittedAt,
              admitted_by_user: newAdmission.admittedByUser,
              paid_until: newAdmission.paidUntil,
              stay_blocks_paid: newAdmission.stayBlocksPaid,
              block_rate: newAdmission.blockRate,
              created_by: authUser.id,
            });
            if (admErr) {
              showToast(`Error guardando ingreso en Supabase: ${admErr.message}`, "error");
              await fetchFromSupabase();
              return;
            }
            if (initialVouchers.length > 0) {
              const { error: vErr } = await sb.from("vouchers").insert(
                initialVouchers.map((v) => ({
                  id: v.id,
                  receipt_number: v.receiptNumber,
                  admission_id: v.admissionId,
                  patient_name: v.patientName,
                  kind: v.kind,
                  description: v.description,
                  doctor_name: v.doctorName ?? "",
                  amount: v.amount,
                  hours_added: v.hoursAdded,
                  recorded_by_name: v.recordedByName,
                  recorded_by_user_id: authUser.id,
                  shift: v.shift,
                }))
              );
              if (vErr) showToast(`Ingreso guardado, error en comprobantes: ${vErr.message}`, "error");
            }
            await sb.from("clinical_notes").insert({
              id: initialNote.id,
              admission_id: initialNote.admissionId,
              author_name: initialNote.authorName,
              author_role: initialNote.authorRole,
              note: initialNote.note,
              created_by: authUser.id,
            });
          }
        }

        const billedDocsCount =
          (input.billAdmittingDoctor && admittingDoc ? 1 : 0) +
          (input.billAttendingDoctor && attendingDoc ? 1 : 0);
        showToast(
          billedDocsCount > 0
            ? `Paciente ${newAdmission.patientName} guardado (+ ${billedDocsCount} honorario(s) médico(s))`
            : `Paciente ${newAdmission.patientName} guardado en Supabase`,
          "ok"
        );
      })();

      return admissionId;
    },
    [
      state.beds,
      state.rooms,
      state.default24hRate,
      state.activeUser,
      nextReceiptSuggestion,
      registerDoctorsIfNew,
      supabaseEnabled,
      authUser,
      fetchFromSupabase,
      showToast,
    ]
  );

  const dischargePatient = useCallback(
    (input: DischargeInput): Admission | null => {
      const target = state.admissions.find((a) => a.id === input.admissionId);
      if (!target) return null;

      const nowIso = new Date().toISOString();
      const activeVouchers = state.vouchers.filter((v) => v.admissionId === target.id && !v.voided);

      const stayTotal = Number(
        activeVouchers
          .filter((v) => v.kind === "stay" || v.kind === "mixed")
          .reduce((s, v) => s + v.amount, 0)
          .toFixed(2)
      );
      const proceduresTotal = Number(
        activeVouchers
          .filter((v) => v.kind === "consumption")
          .reduce((s, v) => s + v.amount, 0)
          .toFixed(2)
      );
      const visitsTotal = Number(
        activeVouchers
          .filter((v) => v.kind === "visit")
          .reduce((s, v) => s + v.amount, 0)
          .toFixed(2)
      );
      const imagingTotal = Number(
        activeVouchers
          .filter((v) => v.kind === "imaging")
          .reduce((s, v) => s + v.amount, 0)
          .toFixed(2)
      );
      const grandTotal = Number((stayTotal + proceduresTotal + visitsTotal + imagingTotal).toFixed(2));

      const dischargedCount = state.admissions.filter((a) => a.status === "discharged").length;
      const reportNumber = `ALTA-${new Date().getFullYear()}-${String(dischargedCount + 1).padStart(4, "0")}`;

      const authDoc = input.authorizingDoctor.trim() || target.attendingDoctor;

      const dischargeReport: DischargeReport = {
        reportNumber,
        dischargeType: input.dischargeType,
        finalDiagnosis: input.finalDiagnosis.trim() || target.diagnosis,
        clinicalSummary: input.clinicalSummary.trim(),
        postDischargeInstructions: input.postDischargeInstructions.trim(),
        authorizingDoctor: authDoc,
        dischargedByUser: input.dischargedByUser.trim() || state.activeUser || "Admin",
        dischargedAt: nowIso,
        stayTotal,
        proceduresTotal,
        visitsTotal,
        imagingTotal,
        grandTotal,
      };

      const updatedAdmission: Admission = {
        ...target,
        status: "discharged",
        dischargedAt: nowIso,
        dischargeReport,
      };

      const egresoNote: ClinicalNote = {
        id: generateUuid(),
        admissionId: target.id,
        authorName: dischargeReport.authorizingDoctor,
        authorRole: input.dischargeType.trim() || "Alta médica",
        note: `Informe ${reportNumber} emitido. Dx final: ${dischargeReport.finalDiagnosis}. Total liquidado: $${grandTotal.toFixed(2)}.`,
        createdAt: nowIso,
      };

      setState((prev) => ({
        ...prev,
        admissions: prev.admissions.map((a) => (a.id === target.id ? updatedAdmission : a)),
        notes: [egresoNote, ...prev.notes],
      }));

      void (async () => {
        if (authDoc) await registerDoctorsIfNew([{ fullName: authDoc }]);
        if (supabaseEnabled && authUser) {
          const sb = getSupabaseBrowserClient();
          if (sb) {
            const { error } = await sb
              .from("admissions")
              .update({
                status: "discharged",
                discharged_at: nowIso,
                discharge_report: dischargeReport,
              })
              .eq("id", target.id);
            if (error) {
              showToast(`Error guardando alta en Supabase: ${error.message}`, "error");
              await fetchFromSupabase();
              return;
            }
            await sb.from("clinical_notes").insert({
              id: egresoNote.id,
              admission_id: egresoNote.admissionId,
              author_name: egresoNote.authorName,
              author_role: egresoNote.authorRole,
              note: egresoNote.note,
              created_by: authUser.id,
            });
          }
        }
        showToast(`Alta médica ${reportNumber} guardada para ${target.patientName}`, "ok");
      })();

      return updatedAdmission;
    },
    [
      state.admissions,
      state.vouchers,
      state.activeUser,
      registerDoctorsIfNew,
      supabaseEnabled,
      authUser,
      fetchFromSupabase,
      showToast,
    ]
  );

  const updateMedicalSheet = useCallback(
    (admissionId: string, patch: Partial<Admission>) => {
      setState((prev) => ({
        ...prev,
        admissions: prev.admissions.map((a) => (a.id === admissionId ? { ...a, ...patch } : a)),
      }));

      void (async () => {
        if (patch.admittingDoctor || patch.attendingDoctor) {
          await registerDoctorsIfNew(
            [patch.admittingDoctor, patch.attendingDoctor]
              .filter((n): n is string => Boolean(n && n.trim()))
              .map((fullName) => ({ fullName }))
          );
        }

        if (supabaseEnabled && authUser) {
          const sb = getSupabaseBrowserClient();
          if (sb) {
            const dbPatch: Record<string, unknown> = {};
            if (patch.billingClientName !== undefined) {
              dbPatch.billing_client_name = patch.billingClientName;
            }
            if (patch.documentId !== undefined) dbPatch.document_id = patch.documentId;
            if (patch.medicalRecordNumber !== undefined) {
              dbPatch.medical_record_number = patch.medicalRecordNumber;
            }
            if (patch.diagnosis !== undefined) dbPatch.diagnosis = patch.diagnosis;
            if (patch.medications !== undefined) dbPatch.medications = patch.medications;
            if (patch.allergies !== undefined) dbPatch.allergies = patch.allergies;
            if (patch.vitals !== undefined) dbPatch.vitals = patch.vitals;
            if (patch.admittingDoctor !== undefined) dbPatch.admitting_doctor = patch.admittingDoctor;
            if (patch.attendingDoctor !== undefined) dbPatch.attending_doctor = patch.attendingDoctor;
            if (patch.emergencyContactName !== undefined) {
              dbPatch.emergency_contact_name = patch.emergencyContactName;
            }
            if (patch.emergencyContactPhone !== undefined) {
              dbPatch.emergency_contact_phone = patch.emergencyContactPhone;
            }
            const { error } = await sb.from("admissions").update(dbPatch).eq("id", admissionId);
            if (error) {
              showToast(`Error actualizando ficha en Supabase: ${error.message}`, "error");
              await fetchFromSupabase();
              return;
            }
          }
        }
        showToast("Ficha médica actualizada", "ok");
      })();
    },
    [registerDoctorsIfNew, supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const addClinicalNote = useCallback(
    (admissionId: string, note: string, authorRole = "Enfermería") => {
      if (!note.trim()) return;
      const item: ClinicalNote = {
        id: generateUuid(),
        admissionId,
        authorName: state.activeUser || "Admin",
        authorRole,
        note: note.trim(),
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        notes: [item, ...prev.notes],
      }));

      void (async () => {
        if (supabaseEnabled && authUser) {
          const sb = getSupabaseBrowserClient();
          if (sb) {
            const { error } = await sb.from("clinical_notes").insert({
              id: item.id,
              admission_id: item.admissionId,
              author_name: item.authorName,
              author_role: item.authorRole,
              note: item.note,
              created_by: authUser.id,
            });
            if (error) {
              showToast(`Error guardando nota en Supabase: ${error.message}`, "error");
              await fetchFromSupabase();
              return;
            }
          }
        }
        showToast("Nota clínica guardada", "ok");
      })();
    },
    [state.activeUser, supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const addRoom = useCallback(
    (name: string, wing: WingSide, bedCount: number, rate24h?: number) => {
      const roomId = generateUuid();
      const sameWing = state.rooms.filter((r) => r.wing === wing);
      const nextNum = (wing === "left" ? 101 : 201) + sameWing.length;
      const code = `HAB-${nextNum}-${Date.now().toString(36).slice(-2).toUpperCase()}`;
      const safeRate =
        rate24h !== undefined && Number.isFinite(rate24h) && rate24h >= 0
          ? Number(rate24h.toFixed(2))
          : state.default24hRate;
      const newRoom: Room = {
        id: roomId,
        code,
        name: name.trim() || `Habitación ${nextNum}`,
        wing,
        displayOrder: sameWing.length + 1,
        rate24h: safeRate,
      };
      const letters = ["A", "B", "C", "D", "E", "F"];
      const safeBeds = Math.max(1, Math.min(6, bedCount));
      const baseSlug = (
        newRoom.name.replace(/^habitaci[oó]n\s*/i, "").trim().slice(0, 12) || String(nextNum)
      ).toUpperCase();
      const takenCodes = new Set(state.beds.map((b) => b.code.trim().toLowerCase()));
      const newBeds: Bed[] = Array.from({ length: safeBeds }, (_, idx) => {
        const suffix = letters[idx] ?? String(idx + 1);
        let candidate = `${baseSlug}-${suffix}`;
        let attempt = 2;
        while (takenCodes.has(candidate.toLowerCase())) {
          candidate = `${baseSlug}-${suffix}${attempt}`;
          attempt += 1;
        }
        takenCodes.add(candidate.toLowerCase());
        return {
          id: generateUuid(),
          roomId,
          code: candidate,
          label: candidate,
          displayOrder: idx + 1,
          isActive: true,
        };
      });

      setState((prev) => ({
        ...prev,
        rooms: [...prev.rooms, newRoom],
        beds: [...prev.beds, ...newBeds],
      }));

      void (async () => {
        if (supabaseEnabled && authUser) {
          const sb = getSupabaseBrowserClient();
          if (sb) {
            const { error: rErr } = await sb.from("rooms").insert({
              id: newRoom.id,
              code: newRoom.code,
              name: newRoom.name,
              wing: newRoom.wing,
              display_order: newRoom.displayOrder,
              rate_24h: newRoom.rate24h,
            });
            if (rErr) {
              showToast(`Error creando habitación: ${rErr.message}`, "error");
              await fetchFromSupabase();
              return;
            }
            const { error: bErr } = await sb.from("beds").insert(
              newBeds.map((b) => ({
                id: b.id,
                room_id: b.roomId,
                code: b.code,
                label: b.label,
                display_order: b.displayOrder,
                is_active: true,
              }))
            );
            if (bErr) {
              showToast(`Error creando camas: ${bErr.message}`, "error");
              await fetchFromSupabase();
              return;
            }
          }
        }
        showToast(`${newRoom.name} guardada ($${safeRate.toFixed(2)}/24h · ${safeBeds} cama(s))`, "ok");
      })();
    },
    [state.rooms, state.default24hRate, supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const updateRoomRate = useCallback(
    (roomId: string, rate24h: number) => {
      if (!Number.isFinite(rate24h) || rate24h < 0) return;
      const safeRate = Number(rate24h.toFixed(2));
      setState((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) => (r.id === roomId ? { ...r, rate24h: safeRate } : r)),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("rooms")
            .update({ rate_24h: safeRate })
            .eq("id", roomId)
            .then(({ error }) => {
              if (error) {
                showToast(`Error actualizando tarifa 24h: ${error.message}`, "error");
                void fetchFromSupabase();
              } else {
                showToast(`Tarifa de habitación actualizada a $${safeRate.toFixed(2)} / 24h`, "ok");
              }
            });
        }
      } else {
        showToast(`Tarifa de habitación actualizada a $${safeRate.toFixed(2)} / 24h`, "ok");
      }
    },
    [supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const renameRoom = useCallback(
    (roomId: string, name: string) => {
      if (!name.trim()) return;
      setState((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) => (r.id === roomId ? { ...r, name: name.trim() } : r)),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("rooms")
            .update({ name: name.trim() })
            .eq("id", roomId)
            .then(({ error }) => {
              if (error) showToast(`Error renombrando habitación: ${error.message}`, "error");
            });
        }
      }
    },
    [supabaseEnabled, authUser, showToast]
  );

  const addBedToRoom = useCallback(
    (roomId: string) => {
      const room = state.rooms.find((r) => r.id === roomId);
      if (!room) return null;
      const existing = state.beds.filter((b) => b.roomId === roomId);
      const letters = ["A", "B", "C", "D", "E", "F", "G", "H"];
      const suffix = letters[existing.length] ?? String(existing.length + 1);
      const baseSlug = (
        room.name.replace(/^habitaci[oó]n\s*/i, "").trim().slice(0, 12) ||
        room.code.replace("HAB-", "").slice(0, 6)
      ).toUpperCase();
      const takenCodes = new Set(state.beds.map((b) => b.code.trim().toLowerCase()));
      let candidate = `${baseSlug}-${suffix}`;
      let attempt = 2;
      while (takenCodes.has(candidate.toLowerCase())) {
        candidate = `${baseSlug}-${suffix}${attempt}`;
        attempt += 1;
      }
      const newBed: Bed = {
        id: generateUuid(),
        roomId,
        code: candidate,
        label: candidate,
        displayOrder: existing.length + 1,
        isActive: true,
      };
      setState((prev) => ({
        ...prev,
        beds: [...prev.beds, newBed],
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("beds")
            .insert({
              id: newBed.id,
              room_id: newBed.roomId,
              code: newBed.code,
              label: newBed.label,
              display_order: newBed.displayOrder,
              is_active: true,
            })
            .then(({ error }) => {
              if (error) {
                showToast(`Error creando cama: ${error.message}`, "error");
                void fetchFromSupabase();
              }
            });
        }
      }
      showToast(`Cama ${newBed.code} agregada a ${room.name}`, "ok");
      return newBed.id;
    },
    [state.rooms, state.beds, supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const renameBed = useCallback(
    (bedId: string, newName: string) => {
      const clean = newName.trim();
      const target = state.beds.find((b) => b.id === bedId);
      if (!target || !clean || clean === target.code) return;

      const duplicate = state.beds.find(
        (b) => b.id !== bedId && b.code.trim().toLowerCase() === clean.toLowerCase()
      );
      if (duplicate) {
        showToast(`Ya existe otra cama con el nombre "${clean}". Elige un nombre único.`, "error");
        return;
      }

      setState((prev) => ({
        ...prev,
        beds: prev.beds.map((b) =>
          b.id === bedId ? { ...b, code: clean, label: clean } : b
        ),
      }));

      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("beds")
            .update({ code: clean, label: clean })
            .eq("id", bedId)
            .then(({ error }) => {
              if (error) {
                showToast(`Error renombrando cama: ${error.message}`, "error");
                void fetchFromSupabase();
              } else {
                showToast(`Cama renombrada a "${clean}"`, "ok");
              }
            });
          return;
        }
      }
      showToast(`Cama renombrada a "${clean}"`, "ok");
    },
    [state.beds, supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const removeBed = useCallback(
    (bedId: string) => {
      if (activeAdmissionsByBed.has(bedId)) {
        showToast("No puedes eliminar una cama con paciente activo. Registra el alta primero.", "error");
        return;
      }
      setState((prev) => ({
        ...prev,
        beds: prev.beds.filter((b) => b.id !== bedId),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("beds")
            .delete()
            .eq("id", bedId)
            .then(({ error }) => {
              if (error) {
                showToast(`Error eliminando cama: ${error.message}`, "error");
                void fetchFromSupabase();
              }
            });
        }
      }
      showToast("Cama eliminada del plano", "warn");
    },
    [activeAdmissionsByBed, supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const removeRoom = useCallback(
    (roomId: string) => {
      const roomBeds = state.beds.filter((b) => b.roomId === roomId);
      if (roomBeds.some((b) => activeAdmissionsByBed.has(b.id))) {
        showToast("La habitación tiene pacientes activos. Libera las camas primero.", "error");
        return;
      }
      setState((prev) => ({
        ...prev,
        rooms: prev.rooms.filter((r) => r.id !== roomId),
        beds: prev.beds.filter((b) => b.roomId !== roomId),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("rooms")
            .delete()
            .eq("id", roomId)
            .then(({ error }) => {
              if (error) {
                showToast(`Error eliminando habitación: ${error.message}`, "error");
                void fetchFromSupabase();
              }
            });
        }
      }
      showToast("Habitación eliminada del plano", "warn");
    },
    [state.beds, activeAdmissionsByBed, supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const addImagingType = useCallback(
    (name: string, defaultPrice: number, modality = "OTROS", subcategory = "") => {
      const cleanName = name.trim();
      if (!cleanName) return;
      const safePrice =
        Number.isFinite(defaultPrice) && defaultPrice >= 0 ? Number(defaultPrice.toFixed(2)) : 0;
      const cleanModality = modality.trim().toUpperCase() || "OTROS";
      const cleanSub = subcategory.trim().toUpperCase();
      const item: ImagingType = {
        id: generateUuid(),
        name: cleanName,
        modality: cleanModality,
        subcategory: cleanSub,
        defaultPrice: safePrice,
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        imagingTypes: [...prev.imagingTypes, item].sort((a, b) => a.name.localeCompare(b.name, "es")),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("imaging_types")
            .insert({
              id: item.id,
              name: item.name,
              modality: item.modality,
              subcategory: item.subcategory,
              default_price: item.defaultPrice,
              is_active: true,
            })
            .then(({ error }) => {
              if (error) {
                showToast(`Error guardando estudio de imagenología: ${error.message}`, "error");
                void fetchFromSupabase();
              } else {
                showToast(`Estudio "${item.name}" guardado en tarifario`, "ok");
              }
            });
          return;
        }
      }
      showToast(`Estudio "${item.name}" guardado`, "ok");
    },
    [supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const updateImagingType = useCallback(
    (
      id: string,
      patch: { name?: string; modality?: string; subcategory?: string; defaultPrice?: number }
    ) => {
      const cleanName = patch.name !== undefined ? patch.name.trim() : undefined;
      const cleanModality = patch.modality !== undefined ? patch.modality.trim().toUpperCase() : undefined;
      const cleanSub = patch.subcategory !== undefined ? patch.subcategory.trim().toUpperCase() : undefined;
      const safePrice =
        patch.defaultPrice !== undefined && Number.isFinite(patch.defaultPrice) && patch.defaultPrice >= 0
          ? Number(patch.defaultPrice.toFixed(2))
          : undefined;

      setState((prev) => ({
        ...prev,
        imagingTypes: prev.imagingTypes
          .map((t) =>
            t.id === id
              ? {
                  ...t,
                  ...(cleanName ? { name: cleanName } : {}),
                  ...(cleanModality ? { modality: cleanModality } : {}),
                  ...(cleanSub !== undefined ? { subcategory: cleanSub } : {}),
                  ...(safePrice !== undefined ? { defaultPrice: safePrice } : {}),
                }
              : t
          )
          .sort((a, b) => a.name.localeCompare(b.name, "es")),
      }));

      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          const dbPatch: Record<string, unknown> = {};
          if (cleanName) dbPatch.name = cleanName;
          if (cleanModality) dbPatch.modality = cleanModality;
          if (cleanSub !== undefined) dbPatch.subcategory = cleanSub;
          if (safePrice !== undefined) dbPatch.default_price = safePrice;
          void sb
            .from("imaging_types")
            .update(dbPatch)
            .eq("id", id)
            .then(({ error }) => {
              if (error) {
                showToast(`Error actualizando tarifario: ${error.message}`, "error");
                void fetchFromSupabase();
              } else {
                showToast("Tarifario de imagenología actualizado", "ok");
              }
            });
          return;
        }
      }
      showToast("Tarifario actualizado", "ok");
    },
    [supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const removeImagingType = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        imagingTypes: prev.imagingTypes.filter((t) => t.id !== id),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("imaging_types")
            .delete()
            .eq("id", id)
            .then(({ error }) => {
              if (error) {
                showToast(`Error eliminando tipo: ${error.message}`, "error");
                void fetchFromSupabase();
              }
            });
        }
      }
      showToast("Tipo de imagenología eliminado", "warn");
    },
    [supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const addOperator = useCallback(
    (input: {
      username: string;
      fullName?: string;
      location?: string;
      area?: string;
      role?: UserRole;
      permissions?: Partial<UserPermissions>;
      accessPinHash?: string;
    }) => {
      const cleanUser = input.username.trim().toUpperCase();
      if (!cleanUser) return;
      const role = normalizeRole(input.role ?? "caja");
      const item: Operator = {
        id: generateUuid(),
        tulaCode: null,
        username: cleanUser,
        fullName: input.fullName?.trim() ?? "",
        location: input.location?.trim() ?? "",
        area: input.area?.trim() ?? "",
        role,
        permissions: input.permissions ?? {},
        accessPinHash: input.accessPinHash ?? "",
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        operators: [...prev.operators, item].sort((a, b) => a.username.localeCompare(b.username, "es")),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("operators")
            .insert({
              id: item.id,
              username: item.username,
              full_name: item.fullName,
              location: item.location,
              area: item.area,
              role: item.role,
              permissions: item.permissions,
              access_pin_hash: item.accessPinHash,
              is_active: true,
            })
            .then(({ error }) => {
              if (error) {
                showToast(`Error guardando usuario: ${error.message}`, "error");
                void fetchFromSupabase();
              } else {
                showToast(`Usuario ${item.username} (${item.role.toUpperCase()}) agregado`, "ok");
              }
            });
          return;
        }
      }
      showToast(`Usuario ${item.username} agregado`, "ok");
    },
    [supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const updateOperator = useCallback(
    (
      id: string,
      patch: {
        fullName?: string;
        location?: string;
        area?: string;
        role?: UserRole;
        permissions?: Partial<UserPermissions>;
        accessPinHash?: string;
        isActive?: boolean;
      }
    ) => {
      setState((prev) => ({
        ...prev,
        operators: prev.operators.map((op) =>
          op.id === id
            ? {
                ...op,
                ...(patch.fullName !== undefined ? { fullName: patch.fullName.trim() } : {}),
                ...(patch.location !== undefined ? { location: patch.location.trim() } : {}),
                ...(patch.area !== undefined ? { area: patch.area.trim().toUpperCase() } : {}),
                ...(patch.role !== undefined ? { role: normalizeRole(patch.role) } : {}),
                ...(patch.permissions !== undefined ? { permissions: patch.permissions } : {}),
                ...(patch.accessPinHash !== undefined ? { accessPinHash: patch.accessPinHash } : {}),
                ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
              }
            : op
        ),
      }));

      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          const dbPatch: Record<string, unknown> = {};
          if (patch.fullName !== undefined) dbPatch.full_name = patch.fullName.trim();
          if (patch.location !== undefined) dbPatch.location = patch.location.trim();
          if (patch.area !== undefined) dbPatch.area = patch.area.trim().toUpperCase();
          if (patch.role !== undefined) dbPatch.role = normalizeRole(patch.role);
          if (patch.permissions !== undefined) dbPatch.permissions = patch.permissions;
          if (patch.accessPinHash !== undefined) dbPatch.access_pin_hash = patch.accessPinHash;
          if (patch.isActive !== undefined) dbPatch.is_active = patch.isActive;
          void sb
            .from("operators")
            .update(dbPatch)
            .eq("id", id)
            .then(({ error }) => {
              if (error) {
                showToast(`Error actualizando usuario: ${error.message}`, "error");
                void fetchFromSupabase();
              } else {
                showToast("Rol y privilegios de usuario actualizados", "ok");
              }
            });
          return;
        }
      }
      showToast("Privilegios actualizados", "ok");
    },
    [supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  // ==================== ÓRDENES A PAGAR (ENFERMERÍA -> CAJA) ====================
  const nextOrderSuggestion = useMemo(() => {
    const nums = state.paymentOrders
      .map((po) => {
        const m = po.orderNumber.match(/(\d+)$/);
        return m ? Number(m[1]) : 0;
      })
      .filter((n) => Number.isFinite(n));
    const maxNum = nums.length > 0 ? Math.max(...nums) : 0;
    return `ORD-${String(maxNum + 1).padStart(4, "0")}`;
  }, [state.paymentOrders]);

  const addPaymentOrder = useCallback(
    (input: NewPaymentOrderInput) => {
      const nowIso = new Date().toISOString();
      const requester = input.requestedByName.trim().toUpperCase() || state.activeUser || "ENF";
      const item: PaymentOrder = {
        id: generateUuid(),
        orderNumber: nextOrderSuggestion,
        admissionId: input.admissionId ?? null,
        patientName: input.patientName.trim(),
        bedCode: input.bedCode?.trim() ?? "",
        category: input.category,
        description: input.description.trim(),
        items: input.items ?? [],
        estimatedAmount: Number((Number(input.estimatedAmount) || 0).toFixed(2)),
        hoursRequested: Math.max(0, Number(input.hoursRequested) || 0),
        doctorName: input.doctorName?.trim() || undefined,
        priority: input.priority ?? "normal",
        status: "pendiente",
        requestedByName: requester,
        paidByName: "",
        receiptNumber: "",
        voucherId: null,
        notes: input.notes?.trim() ?? "",
        paidAt: null,
        createdAt: nowIso,
      };

      setState((prev) => ({
        ...prev,
        activeUser: requester,
        paymentOrders: [item, ...prev.paymentOrders],
      }));

      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("payment_orders")
            .insert({
              id: item.id,
              order_number: item.orderNumber,
              admission_id: item.admissionId,
              patient_name: item.patientName,
              bed_code: item.bedCode,
              category: item.category,
              description: item.description,
              items: item.items,
              estimated_amount: item.estimatedAmount,
              hours_requested: item.hoursRequested,
              doctor_name: item.doctorName ?? "",
              priority: item.priority,
              status: "pendiente",
              requested_by_name: item.requestedByName,
              notes: item.notes,
              created_by: authUser.id,
            })
            .then(({ error }) => {
              if (error) {
                showToast(`Error creando orden a pagar: ${error.message}`, "error");
                void fetchFromSupabase();
              } else {
                showToast(`Orden ${item.orderNumber} enviada a Caja (${item.patientName})`, "ok");
              }
            });
          return;
        }
      }
      showToast(`Orden ${item.orderNumber} enviada a Caja`, "ok");
    },
    [nextOrderSuggestion, state.activeUser, supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const markPaymentOrderPaid = useCallback(
    (orderId: string, details: { receiptNumber: string; paidByName: string; finalAmount?: number }) => {
      const nowIso = new Date().toISOString();
      const cashier = details.paidByName.trim().toUpperCase() || state.activeUser || "CAJA";
      const receipt = details.receiptNumber.trim();
      setState((prev) => ({
        ...prev,
        activeUser: cashier,
        paymentOrders: prev.paymentOrders.map((po) =>
          po.id === orderId
            ? {
                ...po,
                status: "pagada",
                receiptNumber: receipt,
                paidByName: cashier,
                estimatedAmount:
                  details.finalAmount !== undefined
                    ? Number(details.finalAmount.toFixed(2))
                    : po.estimatedAmount,
                paidAt: nowIso,
              }
            : po
        ),
      }));

      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          const patch: Record<string, unknown> = {
            status: "pagada",
            receipt_number: receipt,
            paid_by_name: cashier,
            paid_at: nowIso,
            updated_at: nowIso,
          };
          if (details.finalAmount !== undefined) {
            patch.estimated_amount = Number(details.finalAmount.toFixed(2));
          }
          void sb
            .from("payment_orders")
            .update(patch)
            .eq("id", orderId)
            .then(({ error }) => {
              if (error) {
                showToast(`Error cobrando orden: ${error.message}`, "error");
                void fetchFromSupabase();
              } else {
                showToast(`Orden cobrada con comprobante #${receipt}`, "ok");
              }
            });
          return;
        }
      }
      showToast(`Orden cobrada con comprobante #${receipt}`, "ok");
    },
    [state.activeUser, supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const cancelPaymentOrder = useCallback(
    (orderId: string) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        paymentOrders: prev.paymentOrders.map((po) =>
          po.id === orderId ? { ...po, status: "cancelada" } : po
        ),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("payment_orders")
            .update({ status: "cancelada", updated_at: nowIso })
            .eq("id", orderId)
            .then(({ error }) => {
              if (error) {
                showToast(`Error cancelando orden: ${error.message}`, "error");
                void fetchFromSupabase();
              }
            });
        }
      }
      showToast("Orden a pagar cancelada", "warn");
    },
    [supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const activeOperator = useMemo(() => {
    if (!activeOperatorId) return null;
    return state.operators.find((op) => op.id === activeOperatorId && op.isActive) ?? null;
  }, [activeOperatorId, state.operators]);

  const activeRole: UserRole = activeOperator ? activeOperator.role : "admin";
  const permissions: UserPermissions = useMemo(
    () => resolveOperatorPermissions(activeOperator),
    [activeOperator]
  );

  const selectActiveOperator = useCallback(
    (operatorId: string | null) => {
      setActiveOperatorId(operatorId);
      try {
        if (operatorId) window.sessionStorage.setItem(SESSION_OPERATOR_KEY, operatorId);
        else window.sessionStorage.removeItem(SESSION_OPERATOR_KEY);
      } catch {
        // Ignorar
      }
      if (operatorId) {
        const found = state.operators.find((o) => o.id === operatorId);
        if (found) {
          setState((prev) => ({ ...prev, activeUser: found.username }));
          showToast(`Sesión activa: ${found.username} (${found.role.toUpperCase()})`, "ok");
        }
      } else {
        showToast("Sesión activa: ADMIN (Control Total)", "ok");
      }
    },
    [state.operators, showToast]
  );

  const removeOperator = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        operators: prev.operators.filter((o) => o.id !== id),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("operators")
            .delete()
            .eq("id", id)
            .then(({ error }) => {
              if (error) {
                showToast(`Error eliminando usuario: ${error.message}`, "error");
                void fetchFromSupabase();
              }
            });
        }
      }
      showToast("Usuario eliminado del catálogo", "warn");
    },
    [supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  // ==================== HOLTER / MAPA ====================
  const addMonitoringDevice = useCallback(
    (input: { code: string; name: string; deviceType: DeviceType; defaultPrice: number }) => {
      const cleanCode = input.code.trim().toUpperCase();
      const cleanName = input.name.trim() || cleanCode;
      if (!cleanCode) return;
      const safePrice = Number.isFinite(input.defaultPrice) && input.defaultPrice >= 0 ? Number(input.defaultPrice.toFixed(2)) : 50;
      const item: MonitoringDevice = {
        id: generateUuid(),
        code: cleanCode,
        name: cleanName,
        deviceType: input.deviceType,
        defaultPrice: safePrice,
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        monitoringDevices: [...prev.monitoringDevices, item].sort((a, b) => a.code.localeCompare(b.code)),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("monitoring_devices")
            .insert({
              id: item.id,
              code: item.code,
              name: item.name,
              device_type: item.deviceType,
              default_price: item.defaultPrice,
              is_active: true,
            })
            .then(({ error }) => {
              if (error) {
                showToast(`Error guardando equipo: ${error.message}`, "error");
                void fetchFromSupabase();
              } else {
                showToast(`Equipo ${item.code} guardado`, "ok");
              }
            });
          return;
        }
      }
      showToast(`Equipo ${item.code} guardado`, "ok");
    },
    [supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const removeMonitoringDevice = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        monitoringDevices: prev.monitoringDevices.filter((d) => d.id !== id),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("monitoring_devices")
            .delete()
            .eq("id", id)
            .then(({ error }) => {
              if (error) {
                showToast(`Error eliminando equipo: ${error.message}`, "error");
                void fetchFromSupabase();
              }
            });
        }
      }
      showToast("Equipo eliminado del catálogo", "warn");
    },
    [supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const addDeviceBooking = useCallback(
    (input: NewDeviceBookingInput): boolean => {
      const dev = state.monitoringDevices.find((d) => d.id === input.deviceId);
      if (!dev) return false;

      if (input.returnDate < input.scheduledDate) {
        showToast("La fecha de devolución no puede ser anterior a la fecha agendada.", "error");
        return false;
      }

      const conflict = state.deviceBookings.find(
        (b) =>
          b.deviceId === dev.id &&
          (b.status === "agendado" || b.status === "entregado") &&
          doDateRangesOverlap(b.scheduledDate, b.returnDate, input.scheduledDate, input.returnDate)
      );
      if (conflict) {
        showToast(
          `Bloqueado: ${dev.code} ya está agendado del ${conflict.scheduledDate} al ${conflict.returnDate} con ${conflict.patientName}.`,
          "error"
        );
        return false;
      }

      const operatorName = input.recordedByName.trim().toUpperCase() || state.activeUser || "ADMIN";
      const item: DeviceBooking = {
        id: generateUuid(),
        deviceId: dev.id,
        deviceCode: dev.code,
        deviceName: dev.name,
        deviceType: dev.deviceType,
        patientName: input.patientName.trim(),
        documentId: input.documentId.trim(),
        phone: input.phone.trim(),
        requestingDoctor: input.requestingDoctor.trim(),
        scheduledDate: input.scheduledDate,
        scheduledTime: input.scheduledTime || "08:00",
        returnDate: input.returnDate,
        status: "agendado",
        receiptNumber: input.receiptNumber.trim(),
        amount: Number((Number(input.amount) || 0).toFixed(2)),
        recordedByName: operatorName,
        notes: input.notes.trim(),
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        activeUser: operatorName,
        deviceBookings: [...prev.deviceBookings, item].sort((a, b) =>
          `${a.scheduledDate} ${a.scheduledTime}`.localeCompare(`${b.scheduledDate} ${b.scheduledTime}`)
        ),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("device_bookings")
            .insert({
              id: item.id,
              device_id: item.deviceId,
              device_code: item.deviceCode,
              device_name: item.deviceName,
              device_type: item.deviceType,
              patient_name: item.patientName,
              document_id: item.documentId,
              phone: item.phone,
              requesting_doctor: item.requestingDoctor,
              scheduled_date: item.scheduledDate,
              scheduled_time: item.scheduledTime,
              return_date: item.returnDate,
              status: item.status,
              receipt_number: item.receiptNumber,
              amount: item.amount,
              recorded_by_name: item.recordedByName,
              notes: item.notes,
              created_by: authUser.id,
            })
            .then(({ error }) => {
              if (error) {
                const msg = error.message.includes("device_bookings_no_overlap_active")
                  ? `Bloqueado en Supabase: ${item.deviceCode} ya está ocupado en ese rango de fechas.`
                  : `Error guardando agenda en Supabase: ${error.message}`;
                showToast(msg, "error");
                void fetchFromSupabase();
              } else {
                showToast(`${item.deviceCode} agendado para ${item.patientName} (#${item.receiptNumber})`, "ok");
              }
            });
          return true;
        }
      }
      showToast(`${item.deviceCode} agendado para ${item.patientName}`, "ok");
      return true;
    },
    [
      state.monitoringDevices,
      state.deviceBookings,
      state.activeUser,
      supabaseEnabled,
      authUser,
      fetchFromSupabase,
      showToast,
    ]
  );

  const updateDeviceBookingStatus = useCallback(
    (id: string, status: BookingStatus) => {
      if (status === "agendado" || status === "entregado") {
        const target = state.deviceBookings.find((b) => b.id === id);
        if (target && target.deviceId) {
          const conflict = state.deviceBookings.find(
            (b) =>
              b.id !== id &&
              b.deviceId === target.deviceId &&
              (b.status === "agendado" || b.status === "entregado") &&
              doDateRangesOverlap(b.scheduledDate, b.returnDate, target.scheduledDate, target.returnDate)
          );
          if (conflict) {
            showToast(
              `No se puede reabrir: ${target.deviceCode} ya está agendado del ${conflict.scheduledDate} al ${conflict.returnDate} con ${conflict.patientName}.`,
              "error"
            );
            return;
          }
        }
      }

      setState((prev) => ({
        ...prev,
        deviceBookings: prev.deviceBookings.map((b) => (b.id === id ? { ...b, status } : b)),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("device_bookings")
            .update({ status, updated_at: new Date().toISOString() })
            .eq("id", id)
            .then(({ error }) => {
              if (error) {
                showToast(`Error actualizando estado: ${error.message}`, "error");
                void fetchFromSupabase();
              }
            });
        }
      }
      const label =
        status === "entregado"
          ? "Equipo entregado al paciente"
          : status === "devuelto"
            ? "Equipo devuelto y disponible"
            : status === "cancelado"
              ? "Agenda anulada"
              : "Estado actualizado";
      showToast(label, status === "cancelado" ? "warn" : "ok");
    },
    [state.deviceBookings, supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  // ==================== VACUNAS ====================
  const addVaccineCatalogItem = useCallback(
    (input: {
      name: string;
      defaultDoses: number;
      doseIntervalDays: number;
      doseIntervalsDays?: number[];
      defaultPrice: number;
    }) => {
      const cleanName = input.name.trim();
      if (!cleanName) return;
      const safeDoses = Math.max(1, Math.min(10, Math.round(input.defaultDoses || 1)));
      const cleanIntervals = (input.doseIntervalsDays ?? [])
        .slice(0, Math.max(0, safeDoses - 1))
        .map((d) => Math.max(0, Math.round(d || 0)));
      const fallbackInterval = cleanIntervals[0] ?? Math.max(0, Math.round(input.doseIntervalDays || 0));

      const item: VaccineCatalogItem = {
        id: generateUuid(),
        name: cleanName,
        defaultDoses: safeDoses,
        doseIntervalDays: fallbackInterval,
        doseIntervalsDays: cleanIntervals,
        defaultPrice: Number.isFinite(input.defaultPrice) && input.defaultPrice >= 0 ? Number(input.defaultPrice.toFixed(2)) : 0,
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        vaccineCatalog: [...prev.vaccineCatalog, item].sort((a, b) => a.name.localeCompare(b.name, "es")),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("vaccine_catalog")
            .insert({
              id: item.id,
              name: item.name,
              default_doses: item.defaultDoses,
              dose_interval_days: item.doseIntervalDays,
              dose_intervals_days: item.doseIntervalsDays,
              default_price: item.defaultPrice,
              is_active: true,
            })
            .then(({ error }) => {
              if (error) {
                showToast(`Error guardando vacuna: ${error.message}`, "error");
                void fetchFromSupabase();
              } else {
                showToast(`Vacuna "${item.name}" agregada al catálogo`, "ok");
              }
            });
          return;
        }
      }
      showToast(`Vacuna "${item.name}" agregada`, "ok");
    },
    [supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const updateVaccineCatalogItem = useCallback(
    (
      id: string,
      patch: {
        defaultDoses: number;
        doseIntervalDays: number;
        doseIntervalsDays: number[];
        defaultPrice: number;
      }
    ) => {
      const safeDoses = Math.max(1, Math.min(10, Math.round(patch.defaultDoses || 1)));
      const cleanIntervals = patch.doseIntervalsDays
        .slice(0, Math.max(0, safeDoses - 1))
        .map((d) => Math.max(0, Math.round(d || 0)));
      const fallbackInterval = cleanIntervals[0] ?? Math.max(0, Math.round(patch.doseIntervalDays || 0));
      const safePrice = Number.isFinite(patch.defaultPrice) && patch.defaultPrice >= 0 ? Number(patch.defaultPrice.toFixed(2)) : 0;

      setState((prev) => ({
        ...prev,
        vaccineCatalog: prev.vaccineCatalog.map((v) =>
          v.id === id
            ? {
                ...v,
                defaultDoses: safeDoses,
                doseIntervalDays: fallbackInterval,
                doseIntervalsDays: cleanIntervals,
                defaultPrice: safePrice,
              }
            : v
        ),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("vaccine_catalog")
            .update({
              default_doses: safeDoses,
              dose_interval_days: fallbackInterval,
              dose_intervals_days: cleanIntervals,
              default_price: safePrice,
            })
            .eq("id", id)
            .then(({ error }) => {
              if (error) {
                showToast(`Error actualizando vacuna: ${error.message}`, "error");
                void fetchFromSupabase();
              } else {
                showToast("Tiempos entre dosis actualizados", "ok");
              }
            });
          return;
        }
      }
      showToast("Tiempos entre dosis actualizados", "ok");
    },
    [supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const removeVaccineCatalogItem = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        vaccineCatalog: prev.vaccineCatalog.filter((v) => v.id !== id),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("vaccine_catalog")
            .delete()
            .eq("id", id)
            .then(({ error }) => {
              if (error) {
                showToast(`Error eliminando vacuna: ${error.message}`, "error");
                void fetchFromSupabase();
              }
            });
        }
      }
      showToast("Vacuna eliminada del catálogo", "warn");
    },
    [supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const addVaccineAssignment = useCallback(
    (input: NewVaccineAssignmentInput) => {
      const operatorName = input.recordedByName.trim().toUpperCase() || state.activeUser || "ADMIN";
      const item: VaccineAssignment = {
        id: generateUuid(),
        vaccineId: input.vaccineId,
        vaccineName: input.vaccineName.trim(),
        patientName: input.patientName.trim(),
        documentId: input.documentId.trim(),
        phone: input.phone.trim(),
        doseNumber: Math.max(1, Math.round(input.doseNumber || 1)),
        totalDoses: Math.max(1, Math.round(input.totalDoses || 1)),
        scheduledDate: input.scheduledDate,
        scheduledTime: input.scheduledTime || "09:00",
        nextDoseDate: input.nextDoseDate || null,
        status: input.status,
        lotNumber: input.lotNumber.trim(),
        receiptNumber: input.receiptNumber.trim(),
        amount: Number((Number(input.amount) || 0).toFixed(2)),
        recordedByName: operatorName,
        notes: input.notes.trim(),
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        activeUser: operatorName,
        vaccineAssignments: [...prev.vaccineAssignments, item].sort((a, b) =>
          `${a.scheduledDate} ${a.scheduledTime}`.localeCompare(`${b.scheduledDate} ${b.scheduledTime}`)
        ),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("vaccine_assignments")
            .insert({
              id: item.id,
              vaccine_id: item.vaccineId,
              vaccine_name: item.vaccineName,
              patient_name: item.patientName,
              document_id: item.documentId,
              phone: item.phone,
              dose_number: item.doseNumber,
              total_doses: item.totalDoses,
              scheduled_date: item.scheduledDate,
              scheduled_time: item.scheduledTime,
              next_dose_date: item.nextDoseDate,
              status: item.status,
              lot_number: item.lotNumber,
              receipt_number: item.receiptNumber,
              amount: item.amount,
              recorded_by_name: item.recordedByName,
              notes: item.notes,
              created_by: authUser.id,
            })
            .then(({ error }) => {
              if (error) {
                showToast(`Error guardando vacuna en Supabase: ${error.message}`, "error");
                void fetchFromSupabase();
              } else {
                showToast(`Vacuna ${item.vaccineName} (Dosis ${item.doseNumber}/${item.totalDoses}) guardada`, "ok");
              }
            });
          return;
        }
      }
      showToast(`Vacuna ${item.vaccineName} guardada para ${item.patientName}`, "ok");
    },
    [state.activeUser, supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const updateVaccineAssignmentStatus = useCallback(
    (id: string, status: VaccineStatus) => {
      setState((prev) => ({
        ...prev,
        vaccineAssignments: prev.vaccineAssignments.map((va) => (va.id === id ? { ...va, status } : va)),
      }));
      if (supabaseEnabled && authUser) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          void sb
            .from("vaccine_assignments")
            .update({ status, updated_at: new Date().toISOString() })
            .eq("id", id)
            .then(({ error }) => {
              if (error) {
                showToast(`Error actualizando vacuna: ${error.message}`, "error");
                void fetchFromSupabase();
              }
            });
        }
      }
      showToast(
        status === "aplicada"
          ? "Dosis marcada como aplicada"
          : status === "cancelada"
            ? "Asignación de vacuna anulada"
            : "Estado actualizado",
        status === "cancelada" ? "warn" : "ok"
      );
    },
    [supabaseEnabled, authUser, fetchFromSupabase, showToast]
  );

  const setActiveUser = useCallback((user: string) => {
    setState((prev) => ({ ...prev, activeUser: user }));
  }, []);

  const refreshData = useCallback(() => {
    if (supabaseEnabled && authUser) {
      void fetchFromSupabase().then((ok) => {
        if (ok) showToast("Datos sincronizados desde Supabase", "ok");
      });
      return;
    }
    const fresh = createSeedState(Date.now());
    setState(fresh);
    setNowMs(Date.now());
    showToast("Datos de demostración restaurados", "ok");
  }, [supabaseEnabled, authUser, fetchFromSupabase, showToast]);

  return {
    state,
    loading,
    hydrated,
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
    nextOrderSuggestion,
    activeAdmissionsByBed,
    signInWithSupabase,
    signOutSupabase,
    addVoucher,
    voidVoucher,
    admitPatient,
    dischargePatient,
    updateMedicalSheet,
    addClinicalNote,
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
  };
}
