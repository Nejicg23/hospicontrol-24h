import type { Metadata, Viewport } from "next";
import { Montserrat, Open_Sans, Roboto_Slab } from "next/font/google";
import "./globals.css";

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-heading",
  display: "swap",
});

const openSans = Open_Sans({
  subsets: ["latin"],
  weight: ["400", "600"],
  variable: "--font-body",
  display: "swap",
});

const robotoSlab = Roboto_Slab({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-accent",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Fundasen — Centros Médicos · Hospital del Día",
  description:
    "Sistema clínico institucional de Fundasen (Arquidiócesis de Guayaquil) para hospitalización 24 horas, agendamiento virtual de Holter/MAPA, vacunación, imagenología y reportes digitales.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Fundasen Hospital del Día",
  },
};

export const viewport: Viewport = {
  themeColor: "#6B1D1D",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${montserrat.variable} ${openSans.variable} ${robotoSlab.variable}`}
    >
      <body className="min-h-screen bg-brand-white font-body text-slate-800 antialiased selection:bg-brand-gold-soft selection:text-brand-burgundy">
        {children}
      </body>
    </html>
  );
}
