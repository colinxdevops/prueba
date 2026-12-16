"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { BUCKET_FOTOS } from "@/lib/datos";
import { crearClienteServidor, obtenerUsuario } from "@/lib/supabase/server";

// Todas las acciones verifican la sesión. Además, RLS en la base decide
// qué puede hacer cada quien (solo editar/borrar sus propios equipos).

const TIPOS_FOTO = ["image/jpeg", "image/png", "image/webp"];
const MAX_FOTO = 5 * 1024 * 1024;

async function exigirUsuario() {
  const usuario = await obtenerUsuario();
  if (!usuario) redirect("/login");
  return usuario;
}

function texto(formData: FormData, campo: string) {
  const v = formData.get(campo);
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function numero(formData: FormData, campo: string) {
  const v = texto(formData, campo);
  const n = v ? Number(v) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

function conError(ruta: string, mensaje: string): never {
  redirect(`${ruta}?error=${encodeURIComponent(mensaje)}`);
}

function traducirError(mensaje: string) {
  if (mensaje.includes("invalid input syntax for type inet")) return "La IP no es válida.";
  if (mensaje.includes("row-level security")) return "No tienes permiso para esto.";
  if (mensaje.includes("duplicate key")) return "Ya existe un registro con ese nombre.";
  return mensaje;
}

function fotoValida(formData: FormData) {
  const foto = formData.get("foto");
  if (!(foto instanceof File) || foto.size === 0) return null;
  if (!TIPOS_FOTO.includes(foto.type)) return "La foto debe ser JPG, PNG o WebP.";
  if (foto.size > MAX_FOTO) return "La foto pesa más de 5 MB.";
  return foto;
}

async function subirFoto(usuarioId: string, equipoId: number, foto: File) {
  const supabase = await crearClienteServidor();
  const ext = foto.type.split("/")[1].replace("jpeg", "jpg");
  const ruta = `${usuarioId}/${equipoId}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage
    .from(BUCKET_FOTOS)
    .upload(ruta, foto, { contentType: foto.type });
  if (error) throw new Error(`No se pudo subir la foto: ${error.message}`);
  return ruta;
}

// ---------- Equipos ----------

export async function crearEquipo(formData: FormData) {
  const usuario = await exigirUsuario();
  const nombre = texto(formData, "nombre");
  if (!nombre) conError("/", "El nombre es obligatorio.");

  const foto = fotoValida(formData);
  if (typeof foto === "string") conError("/", foto);

  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("equipos")
    .insert({
      nombre,
      ip: texto(formData, "ip"),
      notas: texto(formData, "notas"),
      ubicacion_id: numero(formData, "ubicacion_id"),
    })
    .select("id")
    .single();
  if (error) conError("/", traducirError(error.message));

  if (foto) {
    try {
      const ruta = await subirFoto(usuario.id, data.id, foto);
      await supabase.from("equipos").update({ foto_path: ruta }).eq("id", data.id);
    } catch (e) {
      conError("/", (e as Error).message);
    }
  }

  revalidatePath("/");
  redirect("/?ok=creado");
}

export async function actualizarEquipo(formData: FormData) {
  const usuario = await exigirUsuario();
  const id = numero(formData, "id");
  if (!id) conError("/", "Equipo inválido.");
  const ruta = `/equipos/${id}`;

  const nombre = texto(formData, "nombre");
  if (!nombre) conError(ruta, "El nombre es obligatorio.");

  const foto = fotoValida(formData);
  if (typeof foto === "string") conError(ruta, foto);

  const supabase = await crearClienteServidor();
  const cambios: Record<string, unknown> = {
    nombre,
    ip: texto(formData, "ip"),
    notas: texto(formData, "notas"),
    ubicacion_id: numero(formData, "ubicacion_id"),
  };

  const fotoAnterior = texto(formData, "foto_path_actual");
  let fotoNueva: string | null = null;
  if (foto) {
    try {
      fotoNueva = await subirFoto(usuario.id, id, foto);
      cambios.foto_path = fotoNueva;
    } catch (e) {
      conError(ruta, (e as Error).message);
    }
  } else if (formData.get("quitar_foto") === "on") {
    cambios.foto_path = null;
  }

  // .select() para saber si RLS dejó pasar el cambio (0 filas = no es tuyo)
  const { data, error } = await supabase.from("equipos").update(cambios).eq("id", id).select("id");
  if (error || !data?.length) {
    if (fotoNueva) await supabase.storage.from(BUCKET_FOTOS).remove([fotoNueva]);
    conError(ruta, error ? traducirError(error.message) : "Solo puedes editar los equipos que tú creaste.");
  }

  if (fotoAnterior && "foto_path" in cambios) {
    await supabase.storage.from(BUCKET_FOTOS).remove([fotoAnterior]);
  }

  revalidatePath("/");
  revalidatePath(ruta);
  redirect(`${ruta}?ok=guardado`);
}

export async function borrarEquipo(formData: FormData) {
  await exigirUsuario();
  const id = numero(formData, "id");
  if (!id) conError("/", "Equipo inválido.");

  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("equipos")
    .delete()
    .eq("id", id)
    .select("foto_path");
  if (error || !data?.length) {
    conError(
      `/equipos/${id}`,
      error ? traducirError(error.message) : "Solo puedes borrar los equipos que tú creaste.",
    );
  }

  const foto = data[0].foto_path;
  if (foto) await supabase.storage.from(BUCKET_FOTOS).remove([foto]);

  revalidatePath("/");
  redirect("/?ok=borrado");
}

// ---------- Ubicaciones ----------

export async function crearUbicacion(formData: FormData) {
  await exigirUsuario();
  const nombre = texto(formData, "nombre");
  if (!nombre) conError("/ubicaciones", "El nombre es obligatorio.");

  const supabase = await crearClienteServidor();
  const { error } = await supabase
    .from("ubicaciones")
    .insert({ nombre, descripcion: texto(formData, "descripcion") });
  if (error) conError("/ubicaciones", traducirError(error.message));

  revalidatePath("/ubicaciones");
  revalidatePath("/");
  redirect("/ubicaciones?ok=creada");
}

// ---------- Sesión ----------

export async function iniciarSesion(formData: FormData) {
  const email = texto(formData, "email");
  const password = formData.get("password");
  if (!email || typeof password !== "string" || !password) {
    conError("/login", "Escribe tu correo y tu contraseña.");
  }

  const supabase = await crearClienteServidor();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) conError("/login", "Correo o contraseña incorrectos.");

  redirect("/");
}

export async function cerrarSesion() {
  const supabase = await crearClienteServidor();
  await supabase.auth.signOut();
  redirect("/login");
}
