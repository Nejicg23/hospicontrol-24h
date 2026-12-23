# HospiControl 24H — Gestión de Pacientes Hospitalizados (PWA)

Aplicación web progresiva (PWA) diseñada con **Next.js 15 + React 19 + Tailwind CSS v4 + Supabase** para gestionar el tiempo de estadía de pacientes hospitalizados con **tarifa cada 24 horas**, llevar el reporte de consumos/comprobantes, consultar una **ficha médica intuitiva** y generar reportes descargables en **Formato Excel (`.xlsx` / `.csv`)**.

## Las 3 Pantallas Principales

1. **Dashboard Principal (Mapa de Camas + Reloj 24h)**
   - Plano visual dividido en **Ala Izquierda** (habitaciones de 2, 3 y 1 cama) y **Ala Derecha** (3 habitaciones individuales), **totalmente editable** desde **Configurar Plano**.
   - Contador regresivo en vivo por tarifa de **24 horas**: verde mientras tiene saldo vigente, alerta por vencer (`< 2h`) y rojo en tiempo negativo cuando vence (`-1:30`, `-5:30`).
   - Estación central con acceso directo **«Ingreso de Comprobante»** y cola de próximos vencimientos.
   - Al tocar cualquier paciente se abre su **Ficha Médica Intuitiva** (alergias destacadas, signos vitales editables, diagnóstico, medicación, notas de evolución, estado de cuenta y alta hospitalaria).

2. **Consumos y Comprobantes**
   - Encabezado con **Usuario** y **Turno (`T`)** + **Total (`T`)** en tiempo real.
   - Tabla `#Comp. | Pcte | Descrip. | Valor` con filtros por turno, tipo (`Estadía +24h`, `Consumo`, `Mixto`), búsqueda y anulación.

3. **Ingreso Hospitalario y Reporte en Formato Excel**
   - Botón destacado **«INGRESO HOSPITALARIO»** para admitir pacientes en camas disponibles con ficha clínica inicial y tarifa de 24 horas.
   - Vista interactiva estilo hoja de cálculo (**Formato Excel**) con fila **`TOTAL`**, pestañas de consolidado por paciente, detalle de comprobantes y estado de cuenta individual, más exportación real a **`.xlsx`** (con fórmulas `=SUM(...)`), **`.csv`** e impresión.

## Ejecución Local

```bash
npm install
npm run dev
```

Abre `http://localhost:3000`.

## Conexión con Supabase

La app funciona de inmediato en **Modo Local** (con datos demo fieles al croquis guardados en `localStorage`). Para conectarla a tu base de datos de Supabase:

1. Copia `.env.example` a `.env.local` y configura `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
2. Ejecuta la migración SQL incluida en [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql) en tu proyecto Supabase.
3. Registra tu usuario en `public.staff_profiles` para habilitar el acceso protegido por RLS.
