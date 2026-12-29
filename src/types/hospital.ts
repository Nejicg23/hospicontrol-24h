export type WingSide = "left" | "right";
export type ShiftName = "Mañana" | "Tarde" | "Noche";
export type VoucherKind = "stay" | "consumption" | "visit" | "imaging" | "mixed";
export type PaymentOrderCategory = VoucherKind | "holter" | "vaccine";
export type PaymentOrderPriority = "normal" | "urgente";
export type PaymentOrderStatus = "pendiente" | "pagada" | "cancelada";
export type AdmissionStatus = "active" | "discharged";
export type ScreenTab = "dashboard" | "ordenes" | "consumos" | "ingresos" | "holter" | "vacunas";
export type DeviceType = "holter" | "mapa";
export type BookingStatus = "agendado" | "entregado" | "devuelto" | "cancelado";
export type VaccineStatus = "agendada" | "aplicada" | "cancelada";
export type DischargeType = string;

export type UserRole = "admin" | "caja" | "enfermeria";

export type PermissionKey =
  | "admit_patient"
  | "create_voucher"
  | "void_voucher"
  | "create_payment_order"
  | "manage_holter"
  | "manage_rooms"
  | "manage_vaccines"
  | "view_reports"
  | "manage_imaging_catalog"
  | "manage_users";

export type UserPermissions = Record<PermissionKey, boolean>;

export interface Doctor {
  id: string;
  fullName: string;
  specialty: string;
  defaultVisitFee: number;
  createdAt: string;
}

export interface ImagingType {
  id: string;
  name: string;
  modality: string;
  subcategory: string;
  defaultPrice: number;
  isActive: boolean;
  createdAt: string;
}

export interface VoucherLineItem {
  id: string;
  imagingTypeId?: string | null;
  modality: string;
  name: string;
  quantity: number;
  unitPrice: number;
  originalPrice?: number;
  subtotal: number;
}

export interface Operator {
  id: string;
  tulaCode: number | null;
  username: string;
  fullName: string;
  location: string;
  area: string;
  role: UserRole;
  permissions: Partial<UserPermissions>;
  accessPinHash: string;
  isActive: boolean;
  createdAt: string;
}

export interface PaymentOrder {
  id: string;
  orderNumber: string;
  admissionId: string | null;
  patientName: string;
  bedCode: string;
  category: PaymentOrderCategory;
  description: string;
  items: VoucherLineItem[];
  estimatedAmount: number;
  hoursRequested: number;
  doctorName?: string;
  priority: PaymentOrderPriority;
  status: PaymentOrderStatus;
  requestedByName: string;
  paidByName: string;
  receiptNumber: string;
  voucherId: string | null;
  notes: string;
  paidAt: string | null;
  createdAt: string;
}

export interface NewPaymentOrderInput {
  admissionId: string | null;
  patientName: string;
  bedCode?: string;
  category: PaymentOrderCategory;
  description: string;
  items?: VoucherLineItem[];
  estimatedAmount: number;
  hoursRequested?: number;
  doctorName?: string;
  priority: PaymentOrderPriority;
  requestedByName: string;
  notes?: string;
}

export interface MonitoringDevice {
  id: string;
  code: string;
  name: string;
  deviceType: DeviceType;
  defaultPrice: number;
  isActive: boolean;
  createdAt: string;
}

export interface DeviceBooking {
  id: string;
  deviceId: string | null;
  deviceCode: string;
  deviceName: string;
  deviceType: DeviceType;
  patientName: string;
  documentId: string;
  phone: string;
  requestingDoctor: string;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:mm
  returnDate: string; // YYYY-MM-DD
  status: BookingStatus;
  receiptNumber: string;
  amount: number;
  recordedByName: string;
  notes: string;
  createdAt: string;
}

export interface NewDeviceBookingInput {
  deviceId: string;
  patientName: string;
  documentId: string;
  phone: string;
  requestingDoctor: string;
  scheduledDate: string;
  scheduledTime: string;
  returnDate: string;
  receiptNumber: string;
  amount: number;
  recordedByName: string;
  notes: string;
}

export interface VaccineCatalogItem {
  id: string;
  name: string;
  defaultDoses: number;
  doseIntervalDays: number;
  /** Intervalo en días entre cada dosis (ej. [30, 150] = D1->D2: 30d, D2->D3: 150d) */
  doseIntervalsDays: number[];
  defaultPrice: number;
  isActive: boolean;
  createdAt: string;
}

export interface VaccineAssignment {
  id: string;
  vaccineId: string | null;
  vaccineName: string;
  patientName: string;
  documentId: string;
  phone: string;
  doseNumber: number;
  totalDoses: number;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:mm
  nextDoseDate: string | null; // YYYY-MM-DD | null
  status: VaccineStatus;
  lotNumber: string;
  receiptNumber: string;
  amount: number;
  recordedByName: string;
  notes: string;
  createdAt: string;
}

export interface NewVaccineAssignmentInput {
  vaccineId: string | null;
  vaccineName: string;
  patientName: string;
  documentId: string;
  phone: string;
  doseNumber: number;
  totalDoses: number;
  scheduledDate: string;
  scheduledTime: string;
  nextDoseDate: string | null;
  status: VaccineStatus;
  lotNumber: string;
  receiptNumber: string;
  amount: number;
  recordedByName: string;
  notes: string;
}

export interface Room {
  id: string;
  code: string;
  name: string;
  wing: WingSide;
  displayOrder: number;
  rate24h: number;
}

export interface Bed {
  id: string;
  roomId: string;
  code: string;
  label: string;
  displayOrder: number;
  isActive: boolean;
}

export interface PatientVitals {
  bp: string;
  hr: string;
  temp: string;
  spo2: string;
  glucose?: string;
  updatedAt: string;
}

export interface DischargeReport {
  reportNumber: string;
  dischargeType: DischargeType;
  finalDiagnosis: string;
  clinicalSummary: string;
  postDischargeInstructions: string;
  authorizingDoctor: string;
  dischargedByUser: string;
  dischargedAt: string;
  stayTotal: number;
  proceduresTotal: number;
  visitsTotal: number;
  imagingTotal?: number;
  grandTotal: number;
}

export interface Admission {
  id: string;
  bedId: string | null;
  status: AdmissionStatus;
  patientName: string;
  billingClientName: string;
  documentId: string;
  medicalRecordNumber: string;
  age: number | null;
  sex: "M" | "F" | "Otro";
  bloodType: string;
  allergies: string[];
  diagnosis: string;
  admittingDoctor: string;
  attendingDoctor: string;
  medications: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  vitals: PatientVitals;
  admittedAt: string;
  admittedByUser: string;
  paidUntil: string;
  stayBlocksPaid: number;
  blockRate: number;
  dischargedAt?: string | null;
  dischargeReport?: DischargeReport | null;
}

export interface Voucher {
  id: string;
  receiptNumber: string;
  admissionId: string;
  patientName: string;
  kind: VoucherKind;
  description: string;
  doctorName?: string;
  items?: VoucherLineItem[];
  amount: number;
  hoursAdded: number;
  recordedByName: string;
  shift: ShiftName;
  voided: boolean;
  createdAt: string;
}

export interface ClinicalNote {
  id: string;
  admissionId: string;
  authorName: string;
  authorRole: string;
  note: string;
  createdAt: string;
}

export interface HospitalState {
  version: number;
  doctors: Doctor[];
  imagingTypes: ImagingType[];
  operators: Operator[];
  monitoringDevices: MonitoringDevice[];
  deviceBookings: DeviceBooking[];
  vaccineCatalog: VaccineCatalogItem[];
  vaccineAssignments: VaccineAssignment[];
  rooms: Room[];
  beds: Bed[];
  admissions: Admission[];
  vouchers: Voucher[];
  paymentOrders: PaymentOrder[];
  notes: ClinicalNote[];
  activeUser: string;
  activeShift: ShiftName;
  default24hRate: number;
  defaultVisitFee: number;
}

export interface NewVoucherInput {
  receiptNumber: string;
  admissionId: string;
  kind: VoucherKind;
  description: string;
  doctorName?: string;
  items?: VoucherLineItem[];
  amount: number;
  hoursToAdd: number;
  recordedByName: string;
  shift: ShiftName;
  paymentOrderId?: string;
}

export interface NewAdmissionInput {
  bedId: string;
  patientName: string;
  billingClientName: string;
  documentId: string;
  medicalRecordNumber: string;
  age: number | null;
  sex: "M" | "F" | "Otro";
  bloodType: string;
  diagnosis: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  admittedAtIso: string;
  initialHours: number;
  initialReceiptNumber: string;
  initialAmount: number;
  // Check 1: Facturar Médico de Ingreso ($30 por defecto)
  billAdmittingDoctor: boolean;
  admittingDoctor: string;
  admittingDoctorReceipt: string;
  admittingDoctorFee: number;
  // Check 2: Facturar Médico Tratante ($50 por defecto)
  billAttendingDoctor: boolean;
  attendingDoctor: string;
  attendingDoctorReceipt: string;
  attendingDoctorFee: number;
  // Usuario libre registrado al finalizar
  recordedByName: string;
  shift: ShiftName;
  paymentOrderId?: string;
}

export interface DischargeInput {
  admissionId: string;
  dischargeType: DischargeType;
  finalDiagnosis: string;
  clinicalSummary: string;
  postDischargeInstructions: string;
  authorizingDoctor: string;
  dischargedByUser: string;
}
