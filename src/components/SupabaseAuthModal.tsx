"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Cloud,
  Lock,
  LogOut,
  Mail,
  Pencil,
  Plus,
  Scan,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import type { ImagingType, Operator } from "@/types/hospital";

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
  }) => void;
  onRemoveOperator: (id: string) => void;
}

export function SupabaseAuthModal({
  isOpen,
  initialTab = "imaging",
  authUser,
  imagingTypes,
  operators,
  onClose,
  onAuth,
  onSignOut,
  onAddImagingType,
  onUpdateImagingType,
  onRemoveImagingType,
  onAddOperator,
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

  // Alta de nuevo usuario operador
  const [newOpUser, setNewOpUser] = useState("");
  const [newOpFullName, setNewOpFullName] = useState("");
  const [newOpLocation, setNewOpLocation] = useState("");
  const [newOpArea, setNewOpArea] = useState("");

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setEditingImgId(null);
    }
  }, [isOpen, initialTab]);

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

  if (!isOpen) return null;

  const handleSubmitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    const res = await onAuth(email.trim(), password);
    setLoading(false);
    if (res.error) {
      setErrorMsg(res.error);
    } else {
      onClose();
    }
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

  const handleCreateOperator = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOpUser.trim()) return;
    onAddOperator({
      username: newOpUser.trim(),
      fullName: newOpFullName.trim(),
      location: newOpLocation.trim(),
      area: newOpArea.trim(),
    });
    setNewOpUser("");
    setNewOpFullName("");
    setNewOpLocation("");
    setNewOpArea("");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-3 backdrop-blur-xs sm:p-5 lg:p-6">
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-sky-100 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-emerald-100 bg-gradient-to-r from-emerald-50 via-sky-50 to-indigo-50 px-6 py-4 text-slate-800">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-6 w-6 text-emerald-600" />
            <div>
              <h3 className="text-base font-extrabold">Panel Admin — Catálogos Privados y Sesión</h3>
              <p className="text-xs text-slate-500">
                Tarifario de Imagenología, usuarios operadores y sesión almacenados en Supabase
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-500 hover:bg-white/80"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Pestañas Admin */}
        <div className="grid grid-cols-3 border-b border-slate-100 bg-slate-50/70 px-3 pt-2">
          {[
            { id: "imaging" as const, label: `Tarifario Imagen (${imagingTypes.length})`, icon: Scan },
            { id: "operators" as const, label: `Usuarios (${operators.length})`, icon: Users },
            { id: "session" as const, label: "Sesión Admin", icon: Cloud },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-t-xl border-b-2 px-2 py-2.5 text-xs font-extrabold transition ${
                  active
                    ? "border-sky-400 bg-white text-sky-900"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {/* TAB 1: TARIFARIO DE IMAGENOLOGÍA */}
          {tab === "imaging" && (
            <div className="space-y-4">
              <form
                onSubmit={handleCreateImagingType}
                className="space-y-3 rounded-2xl border border-cyan-200 bg-cyan-50/60 p-4"
              >
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-cyan-950">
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
                      className="w-full rounded-xl border border-cyan-200 bg-white px-2.5 py-2 text-xs font-extrabold text-slate-800"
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
                      className="w-full rounded-xl border border-cyan-200 bg-white px-3 py-2 text-xs font-semibold uppercase"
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
                      className="w-full rounded-xl border border-cyan-200 bg-white px-3 py-2 text-xs font-semibold uppercase"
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
                      className="w-full rounded-xl border border-cyan-200 bg-white px-3 py-2 text-sm font-bold"
                    />
                  </div>
                  <div className="flex items-end sm:col-span-8">
                    <button
                      type="submit"
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-300 bg-cyan-200 px-4 py-2 text-xs font-extrabold text-cyan-950 hover:bg-cyan-300/80"
                    >
                      <Plus className="h-4 w-4" />
                      Guardar estudio en tarifario
                    </button>
                  </div>
                </div>
              </form>

              {/* Buscador y filtro del tarifario */}
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={imgSearch}
                    onChange={(e) => setImgSearch(e.target.value)}
                    placeholder="Filtrar tarifario por nombre o región..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs font-medium text-slate-900 focus:border-cyan-400 focus:bg-white focus:outline-none"
                  />
                </div>
                <select
                  value={imgModalityFilter}
                  onChange={(e) => setImgModalityFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-extrabold text-slate-700"
                >
                  <option value="ALL">Todas las modalidades ({imagingTypes.length})</option>
                  {IMAGING_MODALITIES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-bold text-slate-500">
                  Mostrando {filteredImaging.length} de {imagingTypes.length} estudios:
                </p>
                {filteredImaging.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                    No hay estudios registrados con ese filtro.
                  </p>
                ) : (
                  <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200 bg-white">
                    {filteredImaging.map((it) => {
                      const isEditing = editingImgId === it.id;
                      return (
                        <div key={it.id} className="px-3.5 py-2.5">
                          {isEditing ? (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
                              <select
                                value={editImgModality}
                                onChange={(e) => setEditImgModality(e.target.value)}
                                className="rounded-lg border border-cyan-300 bg-white px-2 py-1 text-[11px] font-bold sm:col-span-3"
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
                                className="rounded-lg border border-cyan-300 bg-white px-2.5 py-1 text-xs font-bold uppercase sm:col-span-5"
                              />
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={editImgPrice}
                                onChange={(e) => setEditImgPrice(e.target.value)}
                                className="rounded-lg border border-cyan-300 bg-white px-2 py-1 text-right text-xs font-extrabold sm:col-span-2"
                              />
                              <div className="flex justify-end gap-1 sm:col-span-2">
                                <button
                                  type="button"
                                  onClick={() => saveEditImaging(it.id)}
                                  className="rounded-lg border border-emerald-300 bg-emerald-100 p-1.5 text-emerald-800 hover:bg-emerald-200"
                                  title="Guardar cambios"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingImgId(null)}
                                  className="rounded-lg border border-slate-200 bg-slate-100 p-1.5 text-slate-600 hover:bg-slate-200"
                                  title="Cancelar"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="rounded-md border border-cyan-200 bg-cyan-50 px-1.5 py-0.5 text-[10px] font-black text-cyan-900">
                                    {it.modality || "OTROS"}
                                  </span>
                                  <p className="truncate text-xs font-bold text-slate-800">{it.name}</p>
                                </div>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  {it.subcategory ? `${it.subcategory} · ` : ""}
                                  <strong className="text-emerald-800">${it.defaultPrice.toFixed(2)}</strong>
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => startEditImaging(it)}
                                  className="rounded-lg border border-sky-200 bg-sky-50 p-1.5 text-sky-700 hover:bg-sky-100"
                                  title="Editar tarifa"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRemoveImagingType(it.id)}
                                  className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100"
                                  title="Eliminar estudio"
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
                )}
              </div>
            </div>
          )}

          {/* TAB 2: USUARIOS OPERADORES (diminutivo + info interna) */}
          {tab === "operators" && (
            <div className="space-y-4">
              <form
                onSubmit={handleCreateOperator}
                className="space-y-2.5 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4"
              >
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-950">
                  Agregar Usuario Operador
                </h4>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <div className="sm:col-span-4">
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Diminutivo *
                    </label>
                    <input
                      type="text"
                      required
                      value={newOpUser}
                      onChange={(e) => setNewOpUser(e.target.value.toUpperCase())}
                      placeholder="Ej. OP01"
                      className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-extrabold uppercase"
                    />
                  </div>
                  <div className="sm:col-span-8">
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Colaborador (solo info interna)
                    </label>
                    <input
                      type="text"
                      value={newOpFullName}
                      onChange={(e) => setNewOpFullName(e.target.value)}
                      placeholder="Nombre completo interno"
                      className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-6">
                    <input
                      type="text"
                      value={newOpLocation}
                      onChange={(e) => setNewOpLocation(e.target.value)}
                      placeholder="Sede / Ubicación"
                      className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <input
                      type="text"
                      value={newOpArea}
                      onChange={(e) => setNewOpArea(e.target.value.toUpperCase())}
                      placeholder="Área (FAR/CC)"
                      className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs uppercase"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <button
                      type="submit"
                      className="inline-flex w-full items-center justify-center gap-1 rounded-xl border border-indigo-300 bg-indigo-200 px-3 py-2 text-xs font-extrabold text-indigo-950 hover:bg-indigo-300/80"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Agregar
                    </button>
                  </div>
                </div>
              </form>

              <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200 bg-white">
                {operators.map((op) => (
                  <div key={op.id} className="flex items-center justify-between gap-2 px-3.5 py-2">
                    <div className="min-w-0">
                      <p className="text-xs font-black uppercase text-indigo-900">{op.username}</p>
                      <p className="truncate text-[10px] text-slate-500">
                        {op.fullName || "Sin nombre interno"}
                        {op.location ? ` · ${op.location}` : ""}
                        {op.area ? ` (${op.area})` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveOperator(op.id)}
                      className="shrink-0 rounded-lg border border-rose-200 bg-rose-50 p-1 text-rose-700 hover:bg-rose-100"
                      title="Eliminar usuario"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: SESIÓN ADMIN */}
          {tab === "session" && (
            <>
              {authUser ? (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase text-emerald-700">
                      <Cloud className="h-4 w-4" />
                      Admin conectado en tiempo real
                    </p>
                    <p className="mt-1 text-sm font-extrabold text-slate-900">{authUser.email}</p>
                    <p className="mt-1 text-[11px] text-emerald-800">
                      Los comprobantes e ingresos se registran seleccionando el diminutivo del operador desde el catálogo privado de Supabase.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await onSignOut();
                      onClose();
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-extrabold text-rose-700 hover:bg-rose-100"
                  >
                    <LogOut className="h-4 w-4" />
                    Cerrar Sesión Admin
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitAuth} className="space-y-3.5">
                  <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    Inicia sesión con el usuario único <strong>Admin</strong> de Supabase.
                  </p>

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
                    <label className="mb-1 block text-xs font-bold text-slate-600">Contraseña Admin</label>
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
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                      {errorMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-2xl border border-emerald-300 bg-emerald-200 py-3 text-xs font-extrabold text-emerald-950 shadow-xs hover:bg-emerald-300/90 disabled:opacity-60"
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
