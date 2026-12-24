"use client";

interface FundasenBrandMarkProps {
  variant?: "on-dark" | "on-light";
  compact?: boolean;
}

/**
 * Emblema e identidad institucional de Fundasen (Centros Médicos – Hospital del Día)
 * perteneciente a la Arquidiócesis de Guayaquil.
 */
export function FundasenBrandMark({
  variant = "on-dark",
  compact = false,
}: FundasenBrandMarkProps) {
  const isDark = variant === "on-dark";

  return (
    <div className="flex items-center gap-2.5">
      {/* Espacio dedicado para el monograma institucional (Borgoña + Dorado Arquidiocesano) */}
      <div
        className={`flex shrink-0 items-center justify-center rounded-xl border transition ${
          compact ? "h-9 w-9" : "h-11 w-11"
        } ${
          isDark
            ? "border-brand-gold/60 bg-white/10 shadow-xs"
            : "border-brand-gold/70 bg-brand-burgundy shadow-xs"
        }`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 40 40"
          className={compact ? "h-6 w-6" : "h-7 w-7"}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Escudo institucional sutil con acento dorado */}
          <path
            d="M20 3.5L33 8.5V19.5C33 27.6 27.4 34 20 36.5C12.6 34 7 27.6 7 19.5V8.5L20 3.5Z"
            stroke="#C9A236"
            strokeWidth="1.8"
            fill="rgba(201, 162, 54, 0.12)"
          />
          {/* Cruz clínica limpia */}
          <path
            d="M17.5 11.5H22.5V17H28V22H22.5V27.5H17.5V22H12V17H17.5V11.5Z"
            fill="#FFFFFF"
          />
          {/* Detalle dorado central */}
          <circle cx="20" cy="19.5" r="2.1" fill="#C9A236" />
        </svg>
      </div>

      <div className="min-w-0 leading-tight">
        <div className="flex items-baseline gap-1.5">
          <span
            className={`font-heading font-bold tracking-tight ${
              compact ? "text-sm sm:text-base" : "text-lg"
            } ${isDark ? "text-white" : "text-brand-burgundy"}`}
          >
            FUNDASEN
          </span>
          <span
            className={`hidden rounded-full border px-1.5 py-0.5 text-[9px] font-semibold tracking-wider uppercase sm:inline-block ${
              isDark
                ? "border-brand-gold/50 bg-brand-gold/15 text-brand-gold-soft"
                : "border-brand-gold-border bg-brand-gold-soft text-brand-gold-dark"
            }`}
          >
            24/7
          </span>
        </div>
        <p
          className={`truncate text-[10px] font-semibold tracking-wide ${
            isDark ? "text-white/80" : "text-slate-500"
          }`}
        >
          Centros Médicos · Hospital del Día
        </p>
      </div>
    </div>
  );
}
