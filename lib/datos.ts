import "server-only";
import { aUrlPublica } from "./supabase/config";
import { crearClienteServidor } from "./supabase/server";

export const BUCKET_FOTOS = "fotos-equipos";
export const POR_PAGINA = 50;

export type Ubicacion = { id: number; nombre: string; descripcion: string | null };

export type Equipo = {
  id: number;
  nombre: string;
  ip: string | null;
  notas: string | null;
  ubicacion_id: number | null;
  foto_path: string | null;
  creado_por: string;
  creado_en: string;
  actualizado_en: string;
  ubicaciones: { nombre: string } | null;
};

export type EquipoConFoto = Equipo & { foto_url: string | null };

const COLUMNAS =
  "id, nombre, ip, notas, ubicacion_id, foto_path, creado_por, creado_en, actualizado_en, ubicaciones(nombre)";

export async function listarUbicaciones(): Promise<Ubicacion[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("ubicaciones")
    .select("id, nombre, descripcion")
    .order("nombre");
  if (error) throw new Error(error.message);
  return data;
}

export async function listarEquipos(opciones: {
  pagina: number;
  buscar?: string;
  ubicacionId?: number;
}) {
  const supabase = await crearClienteServidor();
  const desde = (opciones.pagina - 1) * POR_PAGINA;

  let consulta = supabase
    .from("equipos")
    .select(COLUMNAS, { count: "exact" })
    .order("creado_en", { ascending: false })
    .order("id", { ascending: false })
    .range(desde, desde + POR_PAGINA - 1);

  if (opciones.buscar) {
    // Escapamos los caracteres especiales del filtro .or() de PostgREST
    const q = opciones.buscar.replace(/[%,()*\\]/g, " ").trim();
    if (q) consulta = consulta.or(`nombre.ilike.%${q}%,notas.ilike.%${q}%`);
  }
  if (opciones.ubicacionId) consulta = consulta.eq("ubicacion_id", opciones.ubicacionId);

  const { data, error, count } = await consulta.returns<Equipo[]>();
  if (error) throw new Error(error.message);

  return { equipos: await conFotos(data), total: count ?? 0 };
}

export async function obtenerEquipo(id: number): Promise<EquipoConFoto | null> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("equipos")
    .select(COLUMNAS)
    .eq("id", id)
    .returns<Equipo[]>()
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const [equipo] = await conFotos([data]);
  return equipo;
}

/** Firma las URLs de las fotos en una sola llamada (bucket privado, válidas 1 hora). */
async function conFotos(equipos: Equipo[]): Promise<EquipoConFoto[]> {
  const rutas = equipos.map((e) => e.foto_path).filter((r): r is string => !!r);
  const urls = new Map<string, string>();

  if (rutas.length > 0) {
    const supabase = await crearClienteServidor();
    const { data } = await supabase.storage.from(BUCKET_FOTOS).createSignedUrls(rutas, 3600);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) urls.set(item.path, aUrlPublica(item.signedUrl));
    }
  }

  return equipos.map((e) => ({
    ...e,
    foto_url: e.foto_path ? (urls.get(e.foto_path) ?? null) : null,
  }));
}
