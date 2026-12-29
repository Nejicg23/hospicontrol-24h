"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Cloud,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Pencil,
  Plus,
  Scan,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import type {
  ImagingType,
  Operator,
  PermissionKey,
  UserPermissions,
  UserRole,
} from "@/types/hospital";
import {
  ALL_PERMISSION_KEYS,
  hashAccessPin,
  PERMISSION_META,
  resolveOperatorPermissions,
  ROLE_DEFAULT_PERMISSIONS,
  ROLE_META,
} from "@/lib/permissions";

export type AdminModalTab = "imaging" | "operators" | "session";

const IMAGING_MODALITIES = [
  "ECOGRAFIA",
  "RAYOS X",
  "TAC",
  "IRM / RMN",
  "DENSITOMETRIA",
  "CONTRASTE / OTROS",
  "OTROS",
];

function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

interface SupabaseAuthModalProps {
  isOpen: boolean;
  initialTab?: AdminModalTab;
  authUser: SupabaseUser | null;
  imagingTypes: ImagingType[];
  operators: Operator[];
  canManageImaging: boolean;
  canManageUsers: boolean;
  onClose: () => void;
  onAuth: (email: string, password: string) => Promise<{ error: string | null }>;
  onSignOut: () => Promise<void>;
  onAddImagingType: (name: string, defaultPrice: number, modality?: string, subcategory?: string) => void;
  onUpdateImagingType: (
    id: string,
    patch: { name?: string; modality?: string; subcategory?: string; defaultPrice?: number }
  ) => void;
  onRemoveImagingType: (id: string) => void;
  onAddOperator: (input: {
    username: string;
    fullName?: string;
    location?: string;
    area?: string;
    role?: UserRole;
    permissions?: Partial<UserPermissions>;
    accessPinHash?: string;
  }) => void;
  onUpdateOperator: (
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
  ) => void;
  onRemoveOperator: (id: string) => void;
}

export function SupabaseAuthModal({
  isOpen,
  initialTab = "operators",
  authUser,
  imagingTypes,
  operators,
  canManageImaging,
  canManageUsers,
  onClose,
  onAuth,
  onSignOut,
  onAddImagingType,
  onUpdateImagingType,
  onRemoveImagingType,
  onAddOperator,
  onUpdateOperator,
  onRemoveOperator,
}: SupabaseAuthModalProps) {
  const [tab, setTab] = useState<AdminModalTab>(initialTab);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Alta y gestión del tarifario de Imagenología
  const [newImgName, setNewImgName] = useState("");
  const [newImgModality, setNewImgModality] = useState("ECOGRAFIA");
  const [newImgSubcategory, setNewImgSubcategory] = useState("");
  const [newImgPrice, setNewImgPrice] = useState("0");
  const [imgSearch, setImgSearch] = useState("");
  const [imgModalityFilter, setImgModalityFilter] = useState("ALL");

  // Edición en línea de un estudio del tarifario
  const [editingImgId, setEditingImgId] = useState<string | null>(null);
  const [editImgName, setEditImgName] = useState("");
  const [editImgModality, setEditImgModality] = useState("OTROS");
  const [editImgSubcategory, setEditImgSubcategory] = useState("");
  const [editImgPrice, setEditImgPrice] = useState("0");

  // Alta de nuevo usuario con rol y privilegios
  const [newOpUser, setNewOpUser] = useState("");
  const [newOpFullName, setNewOpFullName] = useState("");
  const [newOpLocation, setNewOpLocation] = useState("");
  const [newOpArea, setNewOpArea] = useState("");
  const [newOpRole, setNewOpRole] = useState<UserRole>("caja");
  const [newOpPin, setNewOpPin] = useState("");
  const [newOpPerms, setNewOpPerms] = useState<UserPermissions>({ ...ROLE_DEFAULT_PERMISSIONS.caja });
  const [showNewPerms, setShowNewPerms] = useState(false);

  // Filtro y edición de privilegios de usuarios existentes
  const [opSearch, setOpSearch] = useState("");
  const [opRoleFilter, setOpRoleFilter] = useState<"all" | UserRole>("all");
  const [editingOpId, setEditingOpId] = useState<string | null>(null);
  const [editOpRole, setEditOpRole] = useState<UserRole>("caja");
  const [editOpPerms, setEditOpPerms] = useState<UserPermissions>({ ...ROLE_DEFAULT_PERMISSIONS.caja });
  const [editOpPin, setEditOpPin] = useState("");
  const [clearEditOpPin, setClearEditOpPin] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const nextTab =
        initialTab === "operators" && !canManageUsers
          ? canManageImaging
            ? "imaging"
            : "session"
          : initialTab === "imaging" && !canManageImaging
            ? canManageUsers
              ? "operators"
              : "session"
            : initialTab;
      setTab(nextTab);
      setEditingImgId(null);
      setEditingOpId(null);
    }
  }, [isOpen, initialTab, canManageImaging, canManageUsers]);

  const filteredImaging = useMemo(() => {
    const q = normalizeSearch(imgSearch.trim());
    return imagingTypes
      .filter((it) => {
        if (imgModalityFilter !== "ALL" && (it.modality || "OTROS").toUpperCase() !== imgModalityFilter) {
          return false;
        }
        if (q) {
          const hay = normalizeSearch(`${it.modality} ${it.subcategory} ${it.name}`);
          return hay.includes(q);
        }
        return true;
      })
      .sort((a, b) => {
        const mc = (a.modality || "").localeCompare(b.modality || "", "es");
        if (mc !== 0) return mc;
        return a.name.localeCompare(b.name, "es");
      });
  }, [imagingTypes, imgSearch, imgModalityFilter]);

  const filteredOperators = useMemo(() => {
    const q = normalizeSearch(opSearch.trim());
    return operators.filter((op) => {
      if (opRoleFilter !== "all" && op.role !== opRoleFilter) return false;
      if (q) {
        const hay = normalizeSearch(`${op.username} ${op.fullName} ${op.location} ${op.area} ${op.role}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [operators, opSearch, opRoleFilter]);

  if (!isOpen) return null;

  const handleSubmitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    const res = await onAuth(email.trim(), password);
    setLoading(false);
    if (res.error) setErrorMsg(res.error);
    else onClose();
  };

  const handleCreateImagingType = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newImgName.trim()) return;
    onAddImagingType(
      newImgName.trim().toUpperCase(),
      Number(newImgPrice) || 0,
      newImgModality,
      newImgSubcategory.trim().toUpperCase()
    );
    setNewImgName("");
    setNewImgSubcategory("");
    setNewImgPrice("0");
  };

  const startEditImaging = (it: ImagingType) => {
    setEditingImgId(it.id);
    setEditImgName(it.name);
    setEditImgModality((it.modality || "OTROS").toUpperCase());
    setEditImgSubcategory(it.subcategory || "");
    setEditImgPrice(it.defaultPrice.toFixed(2));
  };

  const saveEditImaging = (id: string) => {
    if (!editImgName.trim()) return;
    onUpdateImagingType(id, {
      name: editImgName.trim().toUpperCase(),
      modality: editImgModality,
      subcategory: editImgSubcategory.trim().toUpperCase(),
      defaultPrice: Number(editImgPrice) || 0,
    });
    setEditingImgId(null);
  };

  const handleCreateOperator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOpUser.trim()) return;
    const pinHash = newOpPin.trim() ? await hashAccessPin(newOpPin.trim()) : "";
    onAddOperator({
      username: newOpUser.trim(),
      fullName: newOpFullName.trim(),
      location: newOpLocation.trim(),
      area: newOpArea.trim(),
      role: newOpRole,
      permissions: newOpPerms,
      accessPinHash: pinHash,
    });
    setNewOpUser("");
    setNewOpFullName("");
    setNewOpLocation("");
    setNewOpArea("");
    setNewOpPin("");
    setNewOpRole("caja");
    setNewOpPerms({ ...ROLE_DEFAULT_PERMISSIONS.caja });
    setShowNewPerms(false);
  };

  const startEditOperator = (op: Operator) => {
    setEditingOpId(op.id);
    setEditOpRole(op.role);
    setEditOpPerms(resolveOperatorPermissions(op));
    setEditOpPin("");
    setClearEditOpPin(false);
  };

  const saveEditOperator = async (op: Operator) => {
    const patch: Parameters<typeof onUpdateOperator>[1] = {
      role: editOpRole,
      permissions: editOpPerms,
    };
    if (clearEditOpPin) {
      patch.accessPinHash = "";
    } else if (editOpPin.trim()) {
      patch.accessPinHash = await hashAccessPin(editOpPin.trim());
    }
    onUpdateOperator(op.id, patch);
    setEditingOpId(null);
  };

  const renderPermissionMatrix = (
    perms: UserPermissions,
    onToggle: (key: PermissionKey) => void
  ) => {
    const groups: Array<"Caja / Admisión" | "Enfermería / Clínica" | "Administración"> = [
      "Caja / Admisión",
      "Enfermería / Clínica",
      "Administración",
    ];
    return (
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {groups.map((group) => (
          <div key={group} className="rounded-xl border border-slate-200 bg-brand-white p-2.5">
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-brand-navy">
              {group}
            </p>
            <div className="space-y-1.5">
              {ALL_PERMISSION_KEYS.filter((k) => PERMISSION_META[k].group === group).map((key) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-start gap-2 rounded-lg p-1 text-[11px] hover:bg-brand-neutral"
                >
                  <input
                    type="checkbox"
                    checked={perms[key]}
                    onChange={() => onToggle(key)}
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded accent-brand-burgundy"
                  />
                  <span>
                    <span className="block font-bold text-slate-800">{PERMISSION_META[key].label}</span>
                    <span className="block text-[10px] text-slate-500">
                      {PERMISSION_META[key].description}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="hc-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-3 backdrop-blur-xs sm:p-5 lg:p-6">
      <div className="hc-modal-in flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-brand-white shadow-2xl">
        <div className="hc-grad-burgundy flex items-center justify-between border-b-2 border-brand-gold px-6 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-6 w-6 text-brand-gold" />
            <div>
              <h3 className="font-heading text-base font-bold">
                Panel Admin — Usuarios, Roles, Privilegios y Catálogos
              </h3>
              <p className="text-xs text-white/80">
                Gestiona roles (Admin, Caja, Enfermería), privilegios por usuario y tarifario privado en Supabase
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

        {/* Pestañas Admin */}
        <div className="grid grid-cols-3 border-b border-slate-200 bg-brand-neutral px-3 pt-2">
          {canManageUsers && (
            <button
              type="button"
              onClick={() => setTab("operators")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-t-xl border-b-2 px-2 py-2.5 text-xs font-bold transition ${
                tab === "operators"
                  ? "border-brand-burgundy bg-brand-white text-brand-burgundy"
                  : "border-transparent text-slate-500 hover:text-brand-navy"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span className="truncate">Usuarios y Privilegios ({operators.length})</span>
            </button>
          )}
          {canManageImaging && (
            <button
              type="button"
              onClick={() => setTab("imaging")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-t-xl border-b-2 px-2 py-2.5 text-xs font-bold transition ${
                tab === "imaging"
                  ? "border-brand-burgundy bg-brand-white text-brand-burgundy"
                  : "border-transparent text-slate-500 hover:text-brand-navy"
              }`}
            >
              <Scan className="h-3.5 w-3.5" />
              <span className="truncate">Tarifario Imagen ({imagingTypes.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab("session")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-t-xl border-b-2 px-2 py-2.5 text-xs font-bold transition ${
              tab === "session"
                ? "border-brand-burgundy bg-brand-white text-brand-burgundy"
                : "border-transparent text-slate-500 hover:text-brand-navy"
            }`}
          >
            <Cloud className="h-3.5 w-3.5" />
            <span className="truncate">Sesión Estación</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {/* TAB: USUARIOS, ROLES Y PRIVILEGIOS GRANULARES */}
          {tab === "operators" && canManageUsers && (
            <div className="space-y-4">
              <form
                onSubmit={handleCreateOperator}
                className="space-y-3 rounded-2xl border border-brand-navy-border bg-brand-navy-soft/60 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-brand-navy">
                    Agregar Nuevo Usuario y Asignar Rol / Privilegios
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowNewPerms((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-brand-navy-border bg-brand-white px-2.5 py-1 text-[11px] font-bold text-brand-navy hover:bg-brand-navy-soft"
                  >
                    <Shield className="h-3 w-3" />
                    {showNewPerms ? "Ocultar privilegios" : "Personalizar privilegios"}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Usuario / Diminutivo *
                    </label>
                    <input
                      type="text"
                      required
                      value={newOpUser}
                      onChange={(e) => setNewOpUser(e.target.value.toUpperCase())}
                      placeholder="Ej. ENF01"
                      className="w-full rounded-xl border border-slate-300 bg-brand-white px-3 py-2 text-xs font-bold uppercase"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Nombre completo (interno)
                    </label>
                    <input
                      type="text"
                      value={newOpFullName}
                      onChange={(e) => setNewOpFullName(e.target.value)}
                      placeholder="Nombre del colaborador"
                      className="w-full rounded-xl border border-slate-300 bg-brand-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Rol Base *
                    </label>
                    <select
                      value={newOpRole}
                      onChange={(e) => {
                        const r = e.target.value as UserRole;
                        setNewOpRole(r);
                        setNewOpPerms({ ...ROLE_DEFAULT_PERMISSIONS[r] });
                      }}
                      className="w-full rounded-xl border border-brand-navy-border bg-brand-white px-3 py-2 text-xs font-bold text-brand-navy"
                    >
                      <option value="admin">Admin (Control total)</option>
                      <option value="caja">Caja (Pacientes + Comprobantes)</option>
                      <option value="enfermeria">Enfermería (Órdenes + Holter + Hab. + Vacunas)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      PIN (opcional)
                    </label>
                    <input
                      type="password"
                      value={newOpPin}
                      onChange={(e) => setNewOpPin(e.target.value)}
                      placeholder="Ej. 1234"
                      className="w-full rounded-xl border border-slate-300 bg-brand-white px-3 py-2 text-xs font-bold"
                    />
                  </div>

                  <div className="sm:col-span-5">
                    <input
                      type="text"
                      value={newOpLocation}
                      onChange={(e) => setNewOpLocation(e.target.value)}
                      placeholder="Sede / Ubicación (opcional)"
                      className="w-full rounded-xl border border-slate-300 bg-brand-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <input
                      type="text"
                      value={newOpArea}
                      onChange={(e) => setNewOpArea(e.target.value.toUpperCase())}
                      placeholder="Área (CAJA / ENF / ADM)"
                      className="w-full rounded-xl border border-slate-300 bg-brand-white px-3 py-2 text-xs uppercase"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <button
                      type="submit"
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand-burgundy px-4 py-2 text-xs font-bold text-white hover:bg-brand-burgundy-dark"
                    >
                      <Plus className="h-4 w-4 text-brand-gold" />
                      Crear Usuario
                    </button>
                  </div>
                </div>

                {showNewPerms &&
                  renderPermissionMatrix(newOpPerms, (key) =>
                    setNewOpPerms((prev) => ({ ...prev, [key]: !prev[key] }))
                  )}
              </form>

              {/* Filtros de usuarios */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={opSearch}
                    onChange={(e) => setOpSearch(e.target.value)}
                    placeholder="Buscar usuario, nombre o área..."
                    className="w-full rounded-xl border border-slate-200 bg-brand-neutral py-2 pr-3 pl-9 text-xs font-medium"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(["all", "admin", "caja", "enfermeria"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setOpRoleFilter(r)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                        opRoleFilter === r
                          ? "bg-brand-navy text-white"
                          : "bg-brand-neutral text-slate-600 hover:bg-slate-200/70"
                      }`}
                    >
                      {r === "all" ? "Todos" : ROLE_META[r].label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Lista de usuarios con editor de rol y privilegios */}
              <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200 bg-brand-white">
                {filteredOperators.map((op) => {
                  const isEditing = editingOpId === op.id;
                  const meta = ROLE_META[op.role];
                  const resolved = resolveOperatorPermissions(op);
                  const activeCount = ALL_PERMISSION_KEYS.filter((k) => resolved[k]).length;

                  return (
                    <div key={op.id} className="p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-heading text-xs font-bold uppercase text-slate-900">
                              {op.username}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${meta.badgeClass}`}
                            >
                              {meta.shortLabel}
                            </span>
                            <span className="rounded-full bg-brand-neutral px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              {activeCount}/{ALL_PERMISSION_KEYS.length} privilegios
                            </span>
                            {op.accessPinHash && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-brand-gold-soft px-2 py-0.5 text-[10px] font-bold text-brand-gold-dark">
                                <KeyRound className="h-2.5 w-2.5" />
                                PIN activo
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-slate-500">
                            {op.fullName || "Sin nombre interno"}
                            {op.location ? ` · ${op.location}` : ""}
                            {op.area ? ` (${op.area})` : ""}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => (isEditing ? setEditingOpId(null) : startEditOperator(op))}
                            className="inline-flex items-center gap-1 rounded-lg border border-brand-navy-border bg-brand-navy-soft px-2.5 py-1.5 text-[11px] font-bold text-brand-navy hover:bg-brand-navy hover:text-white"
                          >
                            <Shield className="h-3.5 w-3.5" />
                            {isEditing ? "Cerrar" : "Rol y Privilegios"}
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveOperator(op.id)}
                            className="rounded-lg border border-brand-burgundy-border bg-brand-burgundy-soft p-1.5 text-brand-burgundy hover:bg-brand-burgundy hover:text-white"
                            title="Eliminar usuario"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="mt-3 space-y-3 rounded-2xl border border-brand-gold-border bg-brand-gold-soft/40 p-3.5">
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                            <div className="sm:col-span-5">
                              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                                Rol del Usuario
                              </label>
                              <select
                                value={editOpRole}
                                onChange={(e) => {
                                  const r = e.target.value as UserRole;
                                  setEditOpRole(r);
                                  setEditOpPerms({ ...ROLE_DEFAULT_PERMISSIONS[r] });
                                }}
                                className="w-full rounded-xl border border-slate-300 bg-brand-white px-3 py-2 text-xs font-bold"
                              >
                                <option value="admin">Administrador (Control total)</option>
                                <option value="caja">Caja (Pacientes + Comprobantes)</option>
                                <option value="enfermeria">Enfermería (Órdenes + Holter + Hab. + Vacunas)</option>
                              </select>
                            </div>
                            <div className="sm:col-span-4">
                              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                                Nuevo PIN (dejar vacío para mantener)
                              </label>
                              <input
                                type="password"
                                value={editOpPin}
                                disabled={clearEditOpPin}
                                onChange={(e) => setEditOpPin(e.target.value)}
                                placeholder="Nuevo PIN opcional..."
                                className="w-full rounded-xl border border-slate-300 bg-brand-white px-3 py-2 text-xs font-bold disabled:opacity-50"
                              />
                            </div>
                            <div className="flex items-end sm:col-span-3">
                              {op.accessPinHash && (
                                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-brand-burgundy">
                                  <input
                                    type="checkbox"
                                    checked={clearEditOpPin}
                                    onChange={(e) => setClearEditOpPin(e.target.checked)}
                                    className="h-3.5 w-3.5 accent-brand-burgundy"
                                  />
                                  Quitar PIN
                                </label>
                              )}
                            </div>
                          </div>

                          {renderPermissionMatrix(editOpPerms, (key) =>
                            setEditOpPerms((prev) => ({ ...prev, [key]: !prev[key] }))
                          )}

                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingOpId(null)}
                              className="rounded-xl border border-slate-300 bg-brand-white px-3.5 py-1.5 text-xs font-bold text-slate-700"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => void saveEditOperator(op)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-burgundy px-4 py-1.5 text-xs font-bold text-white hover:bg-brand-burgundy-dark"
                            >
                              <Check className="h-3.5 w-3.5 text-brand-gold" />
                              Guardar Privilegios
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB: TARIFARIO DE IMAGENOLOGÍA */}
          {tab === "imaging" && canManageImaging && (
            <div className="space-y-4">
              <form
                onSubmit={handleCreateImagingType}
                className="space-y-3 rounded-2xl border border-brand-cyan-border bg-brand-cyan-soft/50 p-4"
              >
                <h4 className="text-xs font-bold uppercase tracking-wider text-brand-navy">
                  Agregar Estudio al Tarifario de Imagenología
                </h4>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Modalidad *
                    </label>
                    <select
                      value={newImgModality}
                      onChange={(e) => setNewImgModality(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-brand-white px-2.5 py-2 text-xs font-bold text-slate-800"
                    >
                      {IMAGING_MODALITIES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Subcategoría / Región
                    </label>
                    <input
                      type="text"
                      value={newImgSubcategory}
                      onChange={(e) => setNewImgSubcategory(e.target.value)}
                      placeholder="Ej. CRANEO, DOPPLER"
                      className="w-full rounded-xl border border-slate-300 bg-brand-white px-3 py-2 text-xs font-semibold uppercase"
                    />
                  </div>
                  <div className="sm:col-span-6">
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Nombre del estudio *
                    </label>
                    <input
                      type="text"
                      required
                      value={newImgName}
                      onChange={(e) => setNewImgName(e.target.value)}
                      placeholder="Ej. TAC DE CEREBRO SIMPLE / ECO ABDOMINAL"
                      className="w-full rounded-xl border border-slate-300 bg-brand-white px-3 py-2 text-xs font-semibold uppercase"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Tarifa sugerida ($ USD)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newImgPrice}
                      onChange={(e) => setNewImgPrice(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-brand-white px-3 py-2 text-sm font-bold"
                    />
                  </div>
                  <div className="flex items-end sm:col-span-8">
                    <button
                      type="submit"
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-navy-dark"
                    >
                      <Plus className="h-4 w-4 text-brand-gold" />
                      Guardar estudio en tarifario
                    </button>
                  </div>
                </div>
              </form>

              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={imgSearch}
                    onChange={(e) => setImgSearch(e.target.value)}
                    placeholder="Filtrar tarifario por nombre o región..."
                    className="w-full rounded-xl border border-slate-200 bg-brand-neutral py-2 pr-3 pl-9 text-xs font-medium"
                  />
                </div>
                <select
                  value={imgModalityFilter}
                  onChange={(e) => setImgModalityFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-brand-white px-3 py-2 text-xs font-bold text-slate-700"
                >
                  <option value="ALL">Todas las modalidades ({imagingTypes.length})</option>
                  {IMAGING_MODALITIES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200 bg-brand-white">
                {filteredImaging.map((it) => {
                  const isEditing = editingImgId === it.id;
                  return (
                    <div key={it.id} className="px-3.5 py-2.5">
                      {isEditing ? (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
                          <select
                            value={editImgModality}
                            onChange={(e) => setEditImgModality(e.target.value)}
                            className="rounded-lg border border-brand-cyan bg-brand-white px-2 py-1 text-[11px] font-bold sm:col-span-3"
                          >
                            {IMAGING_MODALITIES.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={editImgName}
                            onChange={(e) => setEditImgName(e.target.value)}
                            className="rounded-lg border border-brand-cyan bg-brand-white px-2.5 py-1 text-xs font-bold uppercase sm:col-span-5"
                          />
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={editImgPrice}
                            onChange={(e) => setEditImgPrice(e.target.value)}
                            className="rounded-lg border border-brand-cyan bg-brand-white px-2 py-1 text-right text-xs font-bold sm:col-span-2"
                          />
                          <div className="flex justify-end gap-1 sm:col-span-2">
                            <button
                              type="button"
                              onClick={() => saveEditImaging(it.id)}
                              className="rounded-lg bg-emerald-100 p-1.5 text-emerald-800 hover:bg-emerald-200"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingImgId(null)}
                              className="rounded-lg bg-slate-100 p-1.5 text-slate-600 hover:bg-slate-200"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-md bg-brand-navy-soft px-1.5 py-0.5 text-[10px] font-bold text-brand-navy">
                                {it.modality || "OTROS"}
                              </span>
                              <p className="truncate text-xs font-bold text-slate-800">{it.name}</p>
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {it.subcategory ? `${it.subcategory} · ` : ""}
                              <strong className="text-brand-burgundy">${it.defaultPrice.toFixed(2)}</strong>
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditImaging(it)}
                              className="rounded-lg border border-brand-navy-border bg-brand-navy-soft p-1.5 text-brand-navy hover:bg-brand-navy hover:text-white"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveImagingType(it.id)}
                              className="rounded-lg border border-brand-burgundy-border bg-brand-burgundy-soft p-1.5 text-brand-burgundy hover:bg-brand-burgundy hover:text-white"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB: SESIÓN DE ESTACIÓN */}
          {tab === "session" && (
            <>
              {authUser ? (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase text-emerald-700">
                      <Cloud className="h-4 w-4" />
                      Estación conectada a Supabase en tiempo real
                    </p>
                    <p className="mt-1 text-sm font-bold text-slate-900">{authUser.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await onSignOut();
                      onClose();
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-brand-burgundy-border bg-brand-burgundy-soft py-2.5 text-xs font-bold text-brand-burgundy hover:bg-brand-burgundy hover:text-white"
                  >
                    <LogOut className="h-4 w-4" />
                    Cerrar Conexión de Estación
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitAuth} className="space-y-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600">Correo Admin</label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@clinica.com"
                        className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm"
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
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm"
                      />
                    </div>
                  </div>
                  {errorMsg && (
                    <div className="rounded-xl bg-brand-burgundy-soft px-3 py-2 text-xs font-bold text-brand-burgundy">
                      {errorMsg}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-brand-burgundy py-3 font-heading text-xs font-bold text-white hover:bg-brand-burgundy-dark disabled:opacity-60"
                  >
                    {loading ? "Conectando..." : "Iniciar Sesión Admin"}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
