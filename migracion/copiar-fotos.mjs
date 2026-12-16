// Copia todos los archivos de un bucket de la nube al Supabase local, con las
// mismas rutas y el mismo tipo. Usa solo fetch (sin dependencias) contra la API
// de Storage, con las llaves secretas de cada lado (saltan RLS: es una copia
// administrativa). Si un archivo ya existe en destino, se reemplaza (upsert),
// así que se puede volver a correr sin duplicar.

const { NUBE_URL, NUBE_SECRET_KEY, LOCAL_URL, LOCAL_SECRET_KEY, BUCKET } = process.env;
for (const [k, v] of Object.entries({ NUBE_URL, NUBE_SECRET_KEY, LOCAL_URL, LOCAL_SECRET_KEY, BUCKET })) {
  if (!v) throw new Error(`Falta ${k} en .env.migracion`);
}

const cab = (llave) => ({ apikey: llave, Authorization: `Bearer ${llave}` });

/** Lista recursivamente todos los archivos del bucket (las carpetas no tienen id). */
async function listar(prefijo = "") {
  const archivos = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await fetch(`${NUBE_URL}/storage/v1/object/list/${BUCKET}`, {
      method: "POST",
      headers: { ...cab(NUBE_SECRET_KEY), "Content-Type": "application/json" },
      body: JSON.stringify({ prefix: prefijo, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }),
    });
    if (!r.ok) throw new Error(`Listar "${prefijo}": ${r.status} ${await r.text()}`);
    const items = await r.json();
    for (const it of items) {
      const ruta = prefijo ? `${prefijo}/${it.name}` : it.name;
      if (it.id) archivos.push({ ruta, tipo: it.metadata?.mimetype, bytes: it.metadata?.size ?? 0 });
      else archivos.push(...(await listar(ruta)));
    }
    if (items.length < 1000) break;
  }
  return archivos;
}

const rutaUrl = (ruta) => ruta.split("/").map(encodeURIComponent).join("/");

const inicio = Date.now();
const archivos = await listar();
const totalBytes = archivos.reduce((s, a) => s + a.bytes, 0);
console.log(`En la nube: ${archivos.length} archivos, ${(totalBytes / 1024 / 1024).toFixed(1)} MB`);

let ok = 0;
const fallos = [];
for (const a of archivos) {
  try {
    const bajada = await fetch(`${NUBE_URL}/storage/v1/object/${BUCKET}/${rutaUrl(a.ruta)}`, {
      headers: cab(NUBE_SECRET_KEY),
    });
    if (!bajada.ok) throw new Error(`bajar: ${bajada.status}`);
    const cuerpo = await bajada.arrayBuffer();

    const subida = await fetch(`${LOCAL_URL}/storage/v1/object/${BUCKET}/${rutaUrl(a.ruta)}`, {
      method: "POST",
      headers: {
        ...cab(LOCAL_SECRET_KEY),
        "Content-Type": a.tipo || bajada.headers.get("content-type") || "application/octet-stream",
        "x-upsert": "true",
      },
      body: cuerpo,
    });
    if (!subida.ok) throw new Error(`subir: ${subida.status} ${await subida.text()}`);
    ok++;
    if (ok % 25 === 0) console.log(`  ${ok}/${archivos.length}…`);
  } catch (e) {
    fallos.push(`${a.ruta}: ${e.message}`);
  }
}

const seg = ((Date.now() - inicio) / 1000).toFixed(1);
console.log(`Copiados ${ok}/${archivos.length} en ${seg} s.`);
if (fallos.length) {
  console.error(`Fallaron ${fallos.length}:\n  ${fallos.join("\n  ")}`);
  process.exit(1);
}
