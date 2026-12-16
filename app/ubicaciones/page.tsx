import Link from "next/link";
import { Suspense } from "react";
import { crearUbicacion } from "../acciones";
import { Avisos } from "../avisos";
import { crearClienteServidor } from "@/lib/supabase/server";

export default function Ubicaciones({ searchParams }: PageProps<"/ubicaciones">) {
  return (
    <>
      <Suspense fallback={null}>
        <Avisos searchParams={searchParams} />
      </Suspense>
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Suspense fallback={<p className="text-sm text-zinc-500">Cargando…</p>}>
          <Lista />
        </Suspense>
        <form action={crearUbicacion} className="tarjeta h-fit space-y-3">
          <h2 className="font-semibold">Nueva ubicación</h2>
          <label className="block text-sm">
            Nombre *
            <input name="nombre" required className="campo mt-1" />
          </label>
          <label className="block text-sm">
            Descripción
            <input name="descripcion" className="campo mt-1" />
          </label>
          <button className="boton w-full">Crear</button>
        </form>
      </div>
    </>
  );
}

async function Lista() {
  const supabase = await crearClienteServidor();
  // Cuenta de equipos por ubicación vía la relación (equipos → ubicaciones)
  const { data, error } = await supabase
    .from("ubicaciones")
    .select("id, nombre, descripcion, equipos(count)")
    .order("nombre");
  if (error) throw new Error(error.message);

  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-zinc-200 text-xs uppercase text-zinc-500 dark:border-zinc-800">
          <tr>
            <th className="px-3 py-2">Ubicación</th>
            <th className="px-3 py-2">Descripción</th>
            <th className="px-3 py-2 text-right">Equipos</th>
          </tr>
        </thead>
        <tbody>
          {data.map((u) => (
            <tr key={u.id} className="border-b border-zinc-100 last:border-0 dark:border-zinc-800">
              <td className="px-3 py-1.5 font-medium">
                <Link href={`/?ubicacion=${u.id}`} className="hover:underline">{u.nombre}</Link>
              </td>
              <td className="px-3 py-1.5 text-zinc-500">{u.descripcion ?? ""}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">
                {(u.equipos as unknown as { count: number }[])[0]?.count ?? 0}
              </td>
            </tr>
          ))}
          {data.length === 0 && (
            <tr>
              <td colSpan={3} className="px-3 py-8 text-center text-zinc-500">No hay ubicaciones.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
