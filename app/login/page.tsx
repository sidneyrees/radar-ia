import type { Metadata } from "next";
import { Radar } from "lucide-react";

export const metadata: Metadata = { title: "Ingresar · Radar IA" };

const MESSAGES: Record<string, string> = {
  not_allowed: "Esta cuenta de Google no tiene acceso a Radar IA.",
  invalid_state: "El enlace de ingreso venció o se abrió en otro navegador. Probá de nuevo.",
  cancelled: "Se canceló el ingreso.",
  exchange_failed: "Falló el ingreso con Google. Probá de nuevo.",
  not_configured: "El ingreso con Google todavía no está configurado en este servidor.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const message = error ? MESSAGES[error] ?? "Falló el ingreso. Probá de nuevo." : null;

  return (
    <div className="login">
      <div className="login-hero">
        <a className="brand" href="/login">
          <span className="brand-mark brand-mark-invert" aria-hidden="true">
            <Radar strokeWidth={2} />
          </span>
          Radar IA
        </a>
        <div className="login-pitch">
          <h1>Ingresá para seguir los lanzamientos de tu stack de IA.</h1>
          <ul>
            <li>Releases de tus herramientas en un solo feed</li>
            <li>Lo que no leíste, marcado y contado por fuente</li>
            <li>Avisos push cuando sale algo nuevo</li>
          </ul>
        </div>
        <p className="login-foot">
          Changelog tracker — GitHub releases y feeds RSS/Atom, con las fuentes que elijas.
        </p>
      </div>

      <main className="login-main">
        <div className="card login-card">
          <div>
            <h2 className="card-title">Ingresar a Radar IA</h2>
            <p className="login-desc">Solo con Google — sin contraseña aparte.</p>
          </div>
          {message && (
            <div className="login-error" role="alert">
              {message}
            </div>
          )}
          {/* Server route that redirects to Google: needs a full navigation, not a <Link>. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="btn btn-outline btn-lg login-google" href="/auth/google">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" />
              <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" />
              <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" />
              <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" />
            </svg>
            Ingresar con Google
          </a>
          <p className="login-note">Acceso limitado a cuentas autorizadas.</p>
        </div>
      </main>
    </div>
  );
}
