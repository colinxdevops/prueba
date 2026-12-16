import { headers } from "next/headers";
import { Suspense } from "react";
import { configSupabase } from "@/lib/supabase/config";
import { crearClienteServidor } from "@/lib/supabase/server";

// Confirma la cadena completa: por dónde sale el servidor a internet,
// si la petición llegó por el túnel de Cloudflare y a qué base apunta.

const IP_ESPERADA = "45.174.110.36";

const ENCABEZADOS = [
  "host",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-forwarded-for",
  "cf-connecting-ip",
  "cf-ipcountry",
  "cf-ray",
  "cf-visitor",
  "cdn-loop",
];

export default function Diagnostico() {
  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Diagnóstico</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">Consultando…</p>}>
        <Datos />
      </Suspense>
    </div>
  );
}

async function ipPublica(): Promise<string> {
  try {
    const r = await fetch("https://api.ipify.org?format=json", {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    return ((await r.json()) as { ip: string }).ip;
  } catch {
    return "no se pudo consultar";
  }
}

async function latenciaBase() {
  const supabase = await crearClienteServidor();
  const inicio = performance.now();
  const { count, error } = await supabase.from("equipos").select("id", { count: "exact", head: true });
  return { ms: Math.round(performance.now() - inicio), count, error: error?.message };
}

async function Datos() {
  const h = await headers();
  const [ip, base] = await Promise.all([ipPublica(), latenciaBase()]);
  const porCloudflare = Boolean(h.get("cf-ray"));
  const { host } = configSupabase();

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Tarjeta titulo="IP pública de salida del servidor" ok={ip === IP_ESPERADA}>
          <span className="font-mono">{ip}</span>
          <span className="block text-xs text-zinc-500">esperada en la VM 150: {IP_ESPERADA}</span>
        </Tarjeta>
        <Tarjeta titulo="¿Llegó por Cloudflare?" ok={porCloudflare}>
          {porCloudflare ? "Sí (hay cf-ray)" : "No (acceso directo / local)"}
        </Tarjeta>
        <Tarjeta titulo="Base de datos" ok={!base.error}>
          <span className="font-mono text-xs break-all">{host}</span>
          <span className="block text-xs text-zinc-500">
            {base.error ? base.error : `${base.count} equipos · ${base.ms} ms`}
          </span>
        </Tarjeta>
      </div>

      <div className="tarjeta">
        <h2 className="mb-2 text-sm font-semibold">Encabezados de la petición</h2>
        <table className="w-full text-left font-mono text-xs">
          <tbody>
            {ENCABEZADOS.map((n) => (
              <tr key={n} className="border-b border-zinc-100 last:border-0 dark:border-zinc-800">
                <td className="py-1 pr-4 text-zinc-500">{n}</td>
                <td className="py-1 break-all">{h.get(n) ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Tarjeta({ titulo, ok, children }: { titulo: string; ok: boolean; children: React.ReactNode }) {
  return (
    <div className={`tarjeta border-l-4 ${ok ? "border-l-emerald-500" : "border-l-amber-500"}`}>
      <p className="mb-1 text-xs text-zinc-500">{titulo}</p>
      <div className="text-sm">{children}</div>
    </div>
  );
}
