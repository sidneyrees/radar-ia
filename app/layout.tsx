import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import SwRegister from "./sw-register";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/Geist-Variable.woff2",
  variable: "--font-sans-ui",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMono-Variable.woff2",
  variable: "--font-mono-ui",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: "Radar IA — changelog tracker",
  description:
    "Sigue los lanzamientos de tu stack de IA (OpenClaw, PaperClip, Hermes, Ollama, n8n) en un solo lugar.",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Tema y sidebar colapsada se aplican antes del primer paint (sin flash).
// La página es ISR, así que no se pueden leer cookies en el server: localStorage alcanza.
const prePaint = `(function(){try{
var t=localStorage.getItem("radar_theme");
if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark");
if(localStorage.getItem("radar_sidebar")==="collapsed")document.documentElement.setAttribute("data-sidebar","collapsed");
}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: prePaint }} />
      </head>
      <body>
        {children}
        <SwRegister />
      </body>
    </html>
  );
}
