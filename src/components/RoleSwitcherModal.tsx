"use client";

import { useState } from "react";
import { Check, KeyRound, ShieldCheck, UserCheck, Users, X } from "lucide-react";
import type { Operator, UserRole } from "@/types/hospital";
import {
  ALL_PERMISSION_KEYS,
  hashAccessPin,
  PERMISSION_META,
  resolveOperatorPermissions,
  ROLE_META,
} from "@/lib/permissions";

interface RoleSwitcherModalProps {
  isOpen: boolean;
  operators: Operator[];
  activeOperator: Operator | null;
  onClose: () => void;
  onSelectOperator: (operatorId: string | null) => void;
}

export function RoleSwitcherModal({
  isOpen,
  operators,
  activeOperator,
  onClose,
  onSelectOperator,
}: RoleSwitcherModalProps) {
  const [roleFilter, setRoleFilter] = useState<"all" | UserRole>("all");
  const [pendingOp, setPendingOp] = useState<Operator | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);

  if (!isOpen) return null;

  const activeList = operators.filter(
    (op) => op.isActive && (roleFilter === "all" || op.role === roleFilter)
  );

  const handleChooseOperator = (op: Operator) => {
    setPinError(null);
    if (op.accessPinHash) {
      setPendingOp(op);
      setPinInput("");
      return;
    }
    onSelectOperator(op.id);
    onClose();
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingOp) return;
    const hashed = await hashAccessPin(pinInput);
    if (hashed !== pendingOp.accessPinHash) {
      setPinError("PIN incorrecto. Verifica con el Administrador.");
      return;
    }
    onSelectOperator(pendingOp.id);
    setPendingOp(null);
    setPinInput("");
    onClose();
  };

  return (
    <div className="hc-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="hc-modal-in flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-brand-white shadow-2xl">
        <div className="hc-grad-burgundy flex items-center justify-between border-b-2 border-brand-gold px-6 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-brand-gold" />
            <div>
              <h3 className="font-heading text-base font-bold">
                Cambiar Usuario / Rol en Estación
              </h3>
              <p className="text-xs text-white/80">
                Selecciona tu perfil (Admin, Caja o Enfermería) para aplicar tus privilegios
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setPendingOp(null);
              onClose();
            }}
            className="rounded-xl p-2 text-white/80 hover:bg-white/15"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
          {pendingOp ? (
            <form
              onSubmit={handleVerifyPin}
              className="space-y-4 rounded-2xl border border-brand-navy-border bg-brand-navy-soft p-5"
            >
              <div className="flex items-center gap-2.5">
                <KeyRound className="h-5 w-5 text-brand-navy" />
                <div>
                  <h4 className="font-heading text-sm font-bold text-brand-navy">
                    PIN requerido para {pendingOp.username}
                  </h4>
                  <p className="text-xs text-slate-600">
                    Rol: {ROLE_META[pendingOp.role].label}
                    {pendingOp.fullName ? ` · ${pendingOp.fullName}` : ""}
                  </p>
                </div>
              </div>
              <input
                type="password"
                autoFocus
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Ingresa tu PIN de acceso..."
                className="w-full rounded-xl border border-brand-navy-border bg-brand-white px-4 py-2.5 text-center text-base font-bold tracking-widest"
              />
              {pinError && (
                <p className="rounded-xl bg-brand-burgundy-soft px-3 py-2 text-xs font-bold text-brand-burgundy">
                  {pinError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingOp(null)}
                  className="rounded-xl border border-slate-300 bg-brand-white px-4 py-2 text-xs font-bold text-slate-700"
                >
                  Volver
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-brand-burgundy px-5 py-2 text-xs font-bold text-white hover:bg-brand-burgundy-dark"
                >
                  Ingresar como {pendingOp.username}
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Acceso maestro Admin */}
              <button
                type="button"
                onClick={() => {
                  onSelectOperator(null);
                  onClose();
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-2xl border-2 p-4 text-left transition ${
                  activeOperator === null
                    ? "border-brand-burgundy bg-brand-burgundy-soft"
                    : "border-slate-200 bg-brand-white hover:border-brand-gold"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-burgundy text-brand-gold">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-heading text-sm font-bold text-brand-burgundy">
                        ADMIN PRINCIPAL
                      </span>
                      <span className="rounded-full bg-brand-burgundy px-2 py-0.5 text-[10px] font-bold text-white">
                        CONTROL TOTAL
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Acceso completo a todos los módulos, catálogos, usuarios y privilegios
                    </p>
                  </div>
                </div>
                {activeOperator === null && (
                  <Check className="h-5 w-5 shrink-0 text-brand-burgundy" />
                )}
              </button>

              {/* Filtros por rol */}
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "all" as const, label: `Todos (${operators.filter((o) => o.isActive).length})` },
                  { id: "admin" as const, label: "Admin" },
                  { id: "caja" as const, label: "Caja" },
                  { id: "enfermeria" as const, label: "Enfermería" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRoleFilter(f.id)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      roleFilter === f.id
                        ? "bg-brand-navy text-white"
                        : "bg-brand-neutral text-slate-600 hover:bg-slate-200/70"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Lista de operadores por rol */}
              <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                {activeList.map((op) => {
                  const isCurrent = activeOperator?.id === op.id;
                  const meta = ROLE_META[op.role];
                  const resolved = resolveOperatorPermissions(op);
                  const activePerms = ALL_PERMISSION_KEYS.filter((k) => resolved[k]);
                  return (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => handleChooseOperator(op)}
                      className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition ${
                        isCurrent
                          ? "border-brand-navy bg-brand-navy-soft"
                          : "border-slate-200 bg-brand-white hover:border-brand-cyan hover:bg-brand-neutral/50"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <UserCheck className="h-4 w-4 text-brand-navy" />
                          <span className="font-heading text-xs font-bold uppercase text-slate-900">
                            {op.username}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${meta.badgeClass}`}
                          >
                            {meta.shortLabel}
                          </span>
                          {op.accessPinHash && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-brand-gold-soft px-2 py-0.5 text-[10px] font-bold text-brand-gold-dark">
                              <KeyRound className="h-2.5 w-2.5" />
                              PIN
                            </span>
                          )}
                        </div>
                        <p className="mt-1 truncate text-[11px] text-slate-500">
                          {activePerms.map((k) => PERMISSION_META[k].label).join(" · ")}
                        </p>
                      </div>
                      {isCurrent && <Check className="h-4 w-4 shrink-0 text-brand-navy" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
