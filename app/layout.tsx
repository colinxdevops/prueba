import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { cerrarSesion } from "./acciones";
import { EnVivo } from "./en-vivo";
import { configSupabase } from "@/lib/supabase/config";
import { obtenerUsuario } from "@/lib/supabase/server";
import "./globals.css";

export const metadata: Metadata = {
  title: "Laboratorio · Equipos",
  description: "Ensayo de migración Supabase nube → self-hosted",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
        <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <Link href="/" className="font-semibold">
              Laboratorio · Equipos
            </Link>
            <Suspense fallback={null}>
              <Sesion />
            </Suspense>
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}

// Lee cookies → va dentro de <Suspense> (requisito de Cache Components).
async function Sesion() {
  const usuario = await obtenerUsuario();
  if (!usuario) return null;
  const { urlPublica, key, host } = configSupabase();

  return (
    <>
      <nav className="flex gap-4 text-sm">
        <Link href="/" className="hover:underline">Equipos</Link>
        <Link href="/ubicaciones" className="hover:underline">Ubicaciones</Link>
        <Link href="/diagnostico" className="hover:underline">Diagnóstico</Link>
      </nav>
      <div className="ml-auto flex items-center gap-4 text-sm">
        <EnVivo url={urlPublica} llave={key} />
        <span className="hidden font-mono text-xs text-zinc-500 sm:inline" title="Base de datos en uso">
          {host}
        </span>
        <span className="text-zinc-600 dark:text-zinc-400">{usuario.email}</span>
        <form action={cerrarSesion}>
          <button className="rounded border border-zinc-300 px-2 py-1 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
            Salir
          </button>
        </form>
      </div>
    </>
  );
}
