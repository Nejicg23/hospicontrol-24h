"use client";

import { useEffect, useState } from "react";
import type { Operator } from "@/types/hospital";

interface OperatorSelectProps {
  operators: Operator[];
  value: string;
  onChange: (username: string) => void;
  label?: string;
  required?: boolean;
  placeholder?: string;
}

/**
 * Selector de usuario operador que muestra únicamente el diminutivo del operador.
 * La información completa del colaborador permanece solo para referencia interna en BD / Admin.
 */
export function OperatorSelect({
  operators,
  value,
  onChange,
  label = "Usuario que registra *",
  required = true,
  placeholder = "Escribe usuario legible...",
}: OperatorSelectProps) {
  const activeOps = operators.filter((o) => o.isActive);
  const matchesList = activeOps.some(
    (o) => o.username.toUpperCase() === value.trim().toUpperCase()
  );
  const [customMode, setCustomMode] = useState(Boolean(value && !matchesList));

  useEffect(() => {
    if (!value) {
      setCustomMode(false);
      return;
    }
    const found = activeOps.some(
      (o) => o.username.toUpperCase() === value.trim().toUpperCase()
    );
    if (found) setCustomMode(false);
  }, [value, activeOps]);

  const selectValue = customMode
    ? "__other__"
    : activeOps.find((o) => o.username.toUpperCase() === value.trim().toUpperCase())
        ?.username ?? "";

  return (
    <div className="space-y-2">
      {label && (
        <label className="block text-xs font-bold text-slate-600">{label}</label>
      )}
      <select
        value={selectValue}
        required={required && !customMode}
        onChange={(e) => {
          const val = e.target.value;
          if (val === "__other__") {
            setCustomMode(true);
            onChange("");
          } else {
            setCustomMode(false);
            onChange(val);
          }
        }}
        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold uppercase text-slate-900"
      >
        <option value="">— Selecciona usuario operador —</option>
        {activeOps.map((op) => (
          <option key={op.id} value={op.username}>
            {op.username}
          </option>
        ))}
        <option value="__other__">+ Otro usuario nuevo...</option>
      </select>

      {customMode && (
        <input
          type="text"
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          placeholder={placeholder}
          className="w-full rounded-xl border border-sky-300 bg-white px-3 py-2 text-sm font-bold uppercase text-slate-900"
        />
      )}
    </div>
  );
}
