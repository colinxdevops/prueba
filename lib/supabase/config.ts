import "server-only";

// Toda la conexión a Supabase sale de aquí. Cambiar de la nube al
// self-hosted = cambiar estas dos variables de entorno y reiniciar el
// contenedor, SIN recompilar.
//
// Importante: NO usar el prefijo NEXT_PUBLIC_. Next.js incrusta esas
// variables al compilar (`next build`) y después ya no cambian. Estas se
// leen en el servidor en cada petición; el navegador las recibe como props.
export function configSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("Faltan SUPABASE_URL o SUPABASE_PUBLISHABLE_KEY en el entorno.");
  }
  return { url, key, host: new URL(url).host };
}
