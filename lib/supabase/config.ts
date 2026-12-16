import "server-only";

// Toda la conexión a Supabase sale de aquí. Cambiar de la nube al
// self-hosted = cambiar estas variables de entorno y reiniciar el
// contenedor, SIN recompilar.
//
// Importante: NO usar el prefijo NEXT_PUBLIC_. Next.js incrusta esas
// variables al compilar (`next build`) y después ya no cambian. Estas se
// leen en el servidor en cada petición; el navegador las recibe como props.
//
//   SUPABASE_URL              URL que usa el servidor de Next. En la VM puede ser
//                             la de la LAN (http://192.168.150.50:8000).
//   SUPABASE_PUBLIC_URL       URL que usa el navegador (Realtime y fotos). Tiene que
//                             ser alcanzable desde internet. Si falta, se usa SUPABASE_URL
//                             (así funciona con Supabase en la nube).
//   SUPABASE_PUBLISHABLE_KEY  Llave pública (anon / publishable).
export function configSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("Faltan SUPABASE_URL o SUPABASE_PUBLISHABLE_KEY en el entorno.");
  }
  const urlPublica = process.env.SUPABASE_PUBLIC_URL || url;
  return { url, key, urlPublica, host: new URL(url).host };
}

/**
 * Las URLs firmadas de Storage salen con el host de SUPABASE_URL. Si el
 * servidor usa la URL de la LAN, el navegador no podría abrirlas desde
 * fuera: se cambia el origen por el público.
 */
export function aUrlPublica(urlFirmada: string) {
  const { url, urlPublica } = configSupabase();
  if (url === urlPublica) return urlFirmada;
  const interna = url.replace(/\/+$/, "");
  return urlFirmada.startsWith(interna)
    ? urlPublica.replace(/\/+$/, "") + urlFirmada.slice(interna.length)
    : urlFirmada;
}
