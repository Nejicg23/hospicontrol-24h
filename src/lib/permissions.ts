import type { Operator, PermissionKey, UserPermissions, UserRole } from "@/types/hospital";

export const ALL_PERMISSION_KEYS: PermissionKey[] = [
  "admit_patient",
  "create_voucher",
  "void_voucher",
  "create_payment_order",
  "manage_holter",
  "manage_rooms",
  "manage_vaccines",
  "view_reports",
  "manage_imaging_catalog",
  "manage_users",
];

export const PERMISSION_META: Record<
  PermissionKey,
  { label: string; description: string; group: "Caja / Admisión" | "Enfermería / Clínica" | "Administración" }
> = {
  admit_patient: {
    label: "Ingreso y ficha de pacientes",
    description: "Admitir nuevos pacientes, editar ficha clínica y emitir altas médicas",
    group: "Caja / Admisión",
  },
  create_voucher: {
    label: "Ingreso de comprobantes y cobros",
    description: "Emitir comprobantes (estadía, ítems, visitas, imagenología) y cobrar órdenes a pagar",
    group: "Caja / Admisión",
  },
  void_voucher: {
    label: "Anular comprobantes",
    description: "Anular comprobantes ya emitidos y revertir horas sumadas",
    group: "Caja / Admisión",
  },
  view_reports: {
    label: "Reportes Excel y estados de cuenta",
    description: "Consultar y exportar reportes consolidados, individuales y de alta",
    group: "Caja / Admisión",
  },
  create_payment_order: {
    label: "Órdenes a pagar (Enfermería → Caja)",
    description: "Emitir y gestionar órdenes de cobro para que Caja las facture",
    group: "Enfermería / Clínica",
  },
  manage_holter: {
    label: "Asignar Holters y MAPAs",
    description: "Agendar, entregar, recibir devoluciones y configurar dispositivos Holter/MAPA",
    group: "Enfermería / Clínica",
  },
  manage_rooms: {
    label: "Modificar habitaciones y camas",
    description: "Crear, renombrar o eliminar habitaciones/camas y ajustar tarifas 24h",
    group: "Enfermería / Clínica",
  },
  manage_vaccines: {
    label: "Ajustar información de vacunas",
    description: "Configurar vacunas, tiempos entre dosis, registrar y actualizar aplicaciones",
    group: "Enfermería / Clínica",
  },
  manage_imaging_catalog: {
    label: "Administrar tarifario de imagenología",
    description: "Agregar, editar tarifas o eliminar estudios de imagenología",
    group: "Administración",
  },
  manage_users: {
    label: "Gestionar usuarios y privilegios",
    description: "Crear nuevos usuarios, asignar roles y personalizar privilegios individuales",
    group: "Administración",
  },
};

export const ROLE_META: Record<
  UserRole,
  { label: string; shortLabel: string; description: string; badgeClass: string }
> = {
  admin: {
    label: "Administrador",
    shortLabel: "ADMIN",
    description: "Control total del sistema, catálogos, usuarios y privilegios",
    badgeClass: "border-brand-gold bg-brand-burgundy text-white",
  },
  caja: {
    label: "Caja",
    shortLabel: "CAJA",
    description: "Ingreso de información del paciente, emisión de comprobantes y cobro de órdenes",
    badgeClass: "border-brand-navy-border bg-brand-navy text-white",
  },
  enfermeria: {
    label: "Enfermería",
    shortLabel: "ENFERMERÍA",
    description: "Órdenes a pagar, Holter/MAPA, modificación de habitaciones y vacunas",
    badgeClass: "border-brand-cyan-border bg-brand-cyan text-white",
  },
};

export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, UserPermissions> = {
  admin: {
    admit_patient: true,
    create_voucher: true,
    void_voucher: true,
    create_payment_order: true,
    manage_holter: true,
    manage_rooms: true,
    manage_vaccines: true,
    view_reports: true,
    manage_imaging_catalog: true,
    manage_users: true,
  },
  caja: {
    admit_patient: true,
    create_voucher: true,
    void_voucher: false,
    create_payment_order: false,
    manage_holter: false,
    manage_rooms: false,
    manage_vaccines: false,
    view_reports: true,
    manage_imaging_catalog: false,
    manage_users: false,
  },
  enfermeria: {
    admit_patient: false,
    create_voucher: false,
    void_voucher: false,
    create_payment_order: true,
    manage_holter: true,
    manage_rooms: true,
    manage_vaccines: true,
    view_reports: false,
    manage_imaging_catalog: false,
    manage_users: false,
  },
};

export function normalizeRole(raw: unknown): UserRole {
  if (raw === "admin" || raw === "caja" || raw === "enfermeria") return raw;
  return "caja";
}

export function resolveRolePermissions(
  role: UserRole,
  custom?: Partial<UserPermissions> | null
): UserPermissions {
  const base = { ...ROLE_DEFAULT_PERMISSIONS[role] };
  if (custom && typeof custom === "object") {
    for (const key of ALL_PERMISSION_KEYS) {
      if (typeof custom[key] === "boolean") {
        base[key] = custom[key] as boolean;
      }
    }
  }
  return base;
}

export function resolveOperatorPermissions(operator: Operator | null): UserPermissions {
  if (!operator) {
    // Sesión raíz Admin (cuando se inicia sesión con la cuenta maestra de Supabase sin cambiar a operador)
    return { ...ROLE_DEFAULT_PERMISSIONS.admin };
  }
  return resolveRolePermissions(operator.role, operator.permissions);
}

/** Hash SHA-256 del PIN de acceso (con fallback determinístico si crypto.subtle no está disponible) */
export async function hashAccessPin(pin: string): Promise<string> {
  const trimmed = pin.trim();
  if (!trimmed) return "";
  const salted = `fundasen-pin-v1:${trimmed}`;
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const data = new TextEncoder().encode(salted);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Fallback determinístico simple para entornos HTTP locales sin subtle
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < salted.length; i++) {
    const ch = salted.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return `fb-${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}
