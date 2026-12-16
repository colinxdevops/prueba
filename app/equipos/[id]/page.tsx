import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { actualizarEquipo, borrarEquipo } from "../../acciones";
import { Avisos } from "../../avisos";
import { CamposEquipo } from "../../campos-equipo";
import { listarUbicaciones, obtenerEquipo } from "@/lib/datos";

export default function EditarEquipo({ params, searchParams }: PageProps<"/equipos/[id]">) {
  return (
    <>
      <Link href="/" className="text-sm text-zinc-500 hover:underline">← Volver a la lista</Link>
      <div className="mt-4">
        <Suspense fallback={null}>
          <Avisos searchParams={searchParams} />
        </Suspense>
        <Suspense fallback={<p className="text-sm text-zinc-500">Cargando…</p>}>
          <Detalle params={params} />
        </Suspense>
      </div>
    </>
  );
}

async function Detalle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) notFound();

  // RLS solo devuelve los equipos propios: uno ajeno llega como null → 404
  const [equipo, ubicaciones] = await Promise.all([obtenerEquipo(numId), listarUbicaciones()]);
  if (!equipo) notFound();

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_16rem]">
      <form action={actualizarEquipo} className="tarjeta space-y-3">
        <h1 className="text-lg font-semibold">Equipo #{equipo.id}</h1>
        <input type="hidden" name="id" value={equipo.id} />
        <input type="hidden" name="foto_path_actual" value={equipo.foto_path ?? ""} />
        <CamposEquipo ubicaciones={ubicaciones} valores={equipo} />
        {equipo.foto_path && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="quitar_foto" /> Quitar la foto actual
          </label>
        )}
        <button className="boton">Guardar cambios</button>
      </form>

      <div className="space-y-4">
        <div className="tarjeta">
          {equipo.foto_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- URL firmada que caduca
            <img src={equipo.foto_url} alt={`Foto de ${equipo.nombre}`} className="w-full rounded object-cover" />
          ) : (
            <p className="text-sm text-zinc-500">Sin foto.</p>
          )}
        </div>
        <dl className="tarjeta space-y-1 text-xs text-zinc-500">
          <div><dt className="inline">Creado: </dt><dd className="inline">{new Date(equipo.creado_en).toLocaleString("es-MX", { timeZone: "America/Mexico_City" })}</dd></div>
          <div><dt className="inline">Actualizado: </dt><dd className="inline">{new Date(equipo.actualizado_en).toLocaleString("es-MX", { timeZone: "America/Mexico_City" })}</dd></div>
        </dl>
        <form action={borrarEquipo}>
          <input type="hidden" name="id" value={equipo.id} />
          <button className="boton-peligro w-full">Borrar equipo</button>
        </form>
      </div>
    </div>
  );
}
