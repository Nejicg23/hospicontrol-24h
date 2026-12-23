import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HospiControl 24H — Gestión de Pacientes Hospitalizados",
  description:
    "Dashboard hospitalario para el control de estadías por tarifa de 24 horas, comprobantes de consumo, ficha médica intuitiva y reportes en formato Excel.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "HospiControl 24H",
  },
};

export const viewport: Viewport = {
  themeColor: "#f0f7ff",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="min-h-screen antialiased selection:bg-emerald-100 selection:text-slate-900">
        {children}
      </body>
    </html>
  );
}
