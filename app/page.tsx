import Link from "next/link";
import { Suspense } from "react";
import { crearEquipo } from "./acciones";
import { Avisos } from "./avisos";
import { CamposEquipo } from "./campos-equipo";
import { listarEquipos, listarUbicaciones, POR_PAGINA } from "@/lib/datos";

type Busqueda = Promise<Record<string, string | string[] | undefined>>;

export default function Inicio({ searchParams }: PageProps<"/">) {
  return (
    <>
      <Suspense fallback={null}>
        <Avisos searchParams={searchParams} />
      </Suspense>
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section>
          <Suspense fallback={<p className="text-sm text-zinc-500">Cargando equipos…</p>}>
            <ListaEquipos searchParams={searchParams} />
          </Suspense>
        </section>
        <aside>
          <Suspense fallback={null}>
            <FormularioNuevo />
          </Suspense>
        </aside>
      </div>
    </>
  );
}

function uno(v: string | string[] | undefined) {
  return typeof v === "string" ? v : undefined;
}

async function ListaEquipos({ searchParams }: { searchParams: Busqueda }) {
  const sp = await searchParams;
  const buscar = uno(sp.q)?.trim() || undefined;
  const ubicacionId = Number(uno(sp.ubicacion)) || undefined;
  const pagina = Math.max(1, Number(uno(sp.pagina)) || 1);

  const [{ equipos, total }, ubicaciones] = await Promise.all([
    listarEquipos({ pagina, buscar, ubicacionId }),
    listarUbicaciones(),
  ]);
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  const enlace = (p: number) => {
    const params = new URLSearchParams();
    if (buscar) params.set("q", buscar);
    if (ubicacionId) params.set("ubicacion", String(ubicacionId));
    if (p > 1) params.set("pagina", String(p));
    const s = params.toString();
    return s ? `/?${s}` : "/";
  };

  return (
    <>
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={buscar} placeholder="Buscar por nombre o notas…" className="campo max-w-xs" />
        <select name="ubicacion" defaultValue={ubicacionId ?? ""} className="campo max-w-[12rem]">
          <option value="">Todas las ubicaciones</option>
          {ubicaciones.map((u) => (
            <option key={u.id} value={u.id}>{u.nombre}</option>
          ))}
        </select>
        <button className="boton">Filtrar</button>
        {(buscar || ubicacionId) && (
          <Link href="/" className="self-center text-sm text-zinc-500 hover:underline">Limpiar</Link>
        )}
      </form>

      <p className="mb-2 text-sm text-zinc-500">
        {total} {total === 1 ? "equipo" : "equipos"} · página {pagina} de {paginas}
      </p>

      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 text-xs uppercase text-zinc-500 dark:border-zinc-800">
            <tr>
              <th className="w-14 px-3 py-2">Foto</th>
              <th className="px-3 py-2">Nombre</th>
              <th className="px-3 py-2">IP</th>
              <th className="px-3 py-2">Ubicación</th>
              <th className="px-3 py-2">Notas</th>
              <th className="px-3 py-2"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {equipos.map((e) => (
              <tr key={e.id} className="border-b border-zinc-100 last:border-0 dark:border-zinc-800">
                <td className="px-3 py-1.5">
                  {e.foto_url ? (
                    // eslint-disable-next-line @next/next/no-img-element -- URL firmada que caduca; no pasa por el optimizador
                    <img src={e.foto_url} alt="" className="h-10 w-10 rounded object-cover" />
                  ) : (
                    <Link
                      href={`/equipos/${e.id}#foto`}
                      title="Subir foto"
                      className="flex h-10 w-10 items-center justify-center rounded border border-dashed border-zinc-300 text-[10px] text-zinc-500 hover:border-zinc-500 hover:text-zinc-800 dark:border-zinc-700 dark:hover:text-zinc-200"
                    >
                      + foto
                    </Link>
                  )}
                </td>
                <td className="px-3 py-1.5">
                  <Link href={`/equipos/${e.id}`} className="font-medium hover:underline">{e.nombre}</Link>
                </td>
                <td className="px-3 py-1.5 font-mono text-xs">{e.ip ?? "—"}</td>
                <td className="px-3 py-1.5">{e.ubicaciones?.nombre ?? "—"}</td>
                <td className="max-w-xs truncate px-3 py-1.5 text-zinc-500">{e.notas ?? ""}</td>
                <td className="px-3 py-1.5 text-right">
                  <Link href={`/equipos/${e.id}`} className="rounded border border-zinc-300 px-2 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
                    Editar
                  </Link>
                </td>
              </tr>
            ))}
            {equipos.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-zinc-500">No hay equipos.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {paginas > 1 && (
        <nav className="mt-4 flex items-center gap-3 text-sm">
          {pagina > 1 && <Link href={enlace(pagina - 1)} className="hover:underline">← Anterior</Link>}
          {pagina < paginas && <Link href={enlace(pagina + 1)} className="hover:underline">Siguiente →</Link>}
        </nav>
      )}
    </>
  );
}

async function FormularioNuevo() {
  const ubicaciones = await listarUbicaciones();
  return (
    <form action={crearEquipo} className="tarjeta space-y-3">
      <h2 className="font-semibold">Nuevo equipo</h2>
      <CamposEquipo ubicaciones={ubicaciones} />
      <button className="boton w-full">Crear</button>
    </form>
  );
}
