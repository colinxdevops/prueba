import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { configSupabase } from "./config";

// Un cliente nuevo por petición (lo exige @supabase/ssr para los encabezados de caché).
export async function crearClienteServidor() {
  const cookieStore = await cookies();
  // Con Partial Prefetching, cookies() puede resolverse durante el prerender, y
  // auth-js llama a Date.now() al cargar la sesión (error "blocking route").
  // io() marca que lo que sigue es de cada petición; en una petición normal
  // o en una Server Action se resuelve de inmediato.
  await io();
  const { url, key } = configSupabase();

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Llamado desde un Server Component: no se pueden escribir cookies.
          // El proxy ya se encarga de refrescar la sesión.
        }
      },
    },
  });
}

/** Devuelve el usuario con sesión, o null. Verifica el JWT (no confía en la cookie a ciegas). */
export async function obtenerUsuario() {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return { id: claims.sub as string, email: (claims.email as string) ?? "" };
}
