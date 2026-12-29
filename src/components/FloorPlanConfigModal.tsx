"use client";

import { useState } from "react";
import { BedDouble, DollarSign, Pencil, Plus, Trash2, X } from "lucide-react";
import type { Admission, Bed, Room, WingSide } from "@/types/hospital";

interface FloorPlanConfigModalProps {
  isOpen: boolean;
  rooms: Room[];
  beds: Bed[];
  default24hRate: number;
  activeAdmissionsByBed: Map<string, Admission>;
  onClose: () => void;
  onAddRoom: (name: string, wing: WingSide, bedCount: number, rate24h: number) => void;
  onRenameRoom: (roomId: string, name: string) => void;
  onUpdateRoomRate: (roomId: string, rate24h: number) => void;
  onAddBedToRoom: (roomId: string) => void;
  onRenameBed: (bedId: string, newCode: string) => void;
  onRemoveBed: (bedId: string) => void;
  onRemoveRoom: (roomId: string) => void;
}

export function FloorPlanConfigModal({
  isOpen,
  rooms,
  beds,
  default24hRate,
  activeAdmissionsByBed,
  onClose,
  onAddRoom,
  onRenameRoom,
  onUpdateRoomRate,
  onAddBedToRoom,
  onRenameBed,
  onRemoveBed,
  onRemoveRoom,
}: FloorPlanConfigModalProps) {
  const [newRoomName, setNewRoomName] = useState("");
  const [newWing, setNewWing] = useState<WingSide>("left");
  const [newBedCount, setNewBedCount] = useState(1);
  const [newRate24h, setNewRate24h] = useState(String(default24hRate));

  if (!isOpen) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedRate = Number(newRate24h);
    const safeRate = Number.isFinite(parsedRate) && parsedRate >= 0 ? parsedRate : default24hRate;
    onAddRoom(newRoomName, newWing, newBedCount, safeRate);
    setNewRoomName("");
    setNewBedCount(1);
    setNewRate24h(String(default24hRate));
  };

  return (
    <div className="hc-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-3 backdrop-blur-xs sm:p-5 lg:p-6">
      <div className="hc-modal-in flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-brand-navy-border/60 bg-white shadow-2xl">
        <div className="hc-grad-navy flex items-center justify-between border-b-2 border-brand-gold px-6 py-4 text-white">
          <div>
            <h3 className="font-heading text-base font-bold text-white lg:text-lg">
              Configurar Plano de Habitaciones
            </h3>
            <p className="text-xs text-white/80">
              Edita el nombre de cada habitación y de cada cama, además de su valor automático de estancia (24h).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-white/80 hover:bg-white/15"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
          {/* Agregar nueva habitación */}
          <form onSubmit={handleCreate} className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4">
            <h4 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-blue-800">
              Nueva Habitación
            </h4>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                  Nombre
                </label>
                <input
                  type="text"
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder="Ej. Habitación 104 / Suite"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                  Ala
                </label>
                <select
                  value={newWing}
                  onChange={(e) => setNewWing(e.target.value as WingSide)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="left">Ala Izquierda</option>
                  <option value="right">Ala Derecha</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                  Camas
                </label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={newBedCount}
                  onChange={(e) => setNewBedCount(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-[10px] font-bold uppercase text-emerald-700">
                  Valor 24h ($ USD)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={newRate24h}
                  onChange={(e) => setNewRate24h(e.target.value)}
                  className="w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm font-extrabold text-emerald-900"
                />
              </div>
            </div>
            <div className="mt-3 flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-burgundy px-4 py-2 text-xs font-bold text-white hover:bg-brand-burgundy-dark"
              >
                <Plus className="h-4 w-4 text-brand-gold" />
                Crear Habitación
              </button>
            </div>
          </form>

          {/* Listado editable por ala (en 2 columnas en escritorio) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {(["left", "right"] as WingSide[]).map((wing) => {
            const wingRooms = rooms
              .filter((r) => r.wing === wing)
              .sort((a, b) => a.displayOrder - b.displayOrder);
            return (
              <div key={wing} className="space-y-2.5">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  {wing === "left" ? "Ala Izquierda" : "Ala Derecha"}
                </h4>
                {wingRooms.map((room) => {
                  const roomBeds = beds.filter((b) => b.roomId === room.id);
                  return (
                    <div
                      key={room.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            defaultValue={room.name}
                            onBlur={(e) => onRenameRoom(room.id, e.target.value)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-900"
                          />
                          <div className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1">
                            <DollarSign className="h-3.5 w-3.5 text-emerald-700" />
                            <input
                              key={`${room.id}-${room.rate24h}`}
                              type="number"
                              step="0.01"
                              min="0"
                              defaultValue={room.rate24h}
                              onBlur={(e) => {
                                const val = Number(e.target.value);
                                if (Number.isFinite(val) && val >= 0 && val !== room.rate24h) {
                                  onUpdateRoomRate(room.id, val);
                                }
                              }}
                              aria-label={`Tarifa 24 horas de ${room.name}`}
                              className="w-16 bg-transparent text-xs font-black text-emerald-900 focus:outline-none"
                            />
                            <span className="text-[10px] font-bold text-emerald-700">/ 24h</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onAddBedToRoom(room.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-100 px-2.5 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-200"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Cama
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveRoom(room.id)}
                            className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                            title="Eliminar habitación"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {roomBeds.map((bed) => {
                          const occupied = activeAdmissionsByBed.has(bed.id);
                          return (
                            <div
                              key={`${bed.id}-${bed.code}`}
                              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                occupied
                                  ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                                  : "border-slate-200 bg-white text-slate-700 hover:border-brand-cyan-border"
                              }`}
                            >
                              <BedDouble className="h-3.5 w-3.5 shrink-0 text-brand-navy" />
                              <input
                                type="text"
                                defaultValue={bed.code}
                                aria-label={`Nombre de la cama ${bed.code}`}
                                title="Haz clic para cambiar el nombre de la cama"
                                onBlur={(e) => {
                                  const nextVal = e.target.value.trim();
                                  if (!nextVal) {
                                    e.target.value = bed.code;
                                    return;
                                  }
                                  if (nextVal !== bed.code) {
                                    onRenameBed(bed.id, nextVal);
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.currentTarget.blur();
                                  } else if (e.key === "Escape") {
                                    e.currentTarget.value = bed.code;
                                    e.currentTarget.blur();
                                  }
                                }}
                                className="w-24 rounded-md border border-transparent bg-transparent px-1 py-0.5 text-xs font-bold text-slate-900 transition focus:border-brand-cyan focus:bg-white focus:outline-none"
                              />
                              <Pencil className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                              {occupied ? (
                                <span className="rounded-full bg-emerald-200/70 px-1.5 py-0.5 text-[9px] font-bold text-emerald-900">
                                  Ocupada
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onRemoveBed(bed.id)}
                                  className="ml-0.5 rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                  title="Quitar cama"
                                  aria-label={`Quitar cama ${bed.code}`}
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
          </div>
        </div>
      </div>
    </div>
  );
}
