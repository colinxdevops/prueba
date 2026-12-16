#!/usr/bin/env node
// Carga datos de prueba en el laboratorio: equipos y fotos para cada usuario.
//
// Entra como cada usuario (llave publicable + su contraseña), igual que el
// sitio. No usa service_role: así también se prueba RLS y Storage.
//
// Uso:
//   1. Crear los usuarios en Supabase Studio (Authentication → Add user).
//   2. Poner sus credenciales en .env.sembrado (está en .gitignore):
//        LAB_USUARIOS=correo1:contraseña1,correo2:contraseña2,correo3:contraseña3
//   3. node scripts/sembrar.mjs            (por defecto 200 equipos y 30 fotos por usuario)
//      node scripts/sembrar.mjs 50 10      (50 equipos y 10 fotos por usuario)
//
// Si un usuario ya tiene equipos, se salta (para no duplicar).

import { createClient } from "@supabase/supabase-js";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
process.loadEnvFile(join(raiz, ".env"));
process.loadEnvFile(join(raiz, ".env.sembrado"));

const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, LAB_USUARIOS } = process.env;
if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !LAB_USUARIOS) {
  console.error("Faltan SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY (.env) o LAB_USUARIOS (.env.sembrado).");
  process.exit(1);
}

const EQUIPOS_POR_USUARIO = Number(process.argv[2] ?? 200);
const FOTOS_POR_USUARIO = Number(process.argv[3] ?? 30);
const BUCKET = "fotos-equipos";

const dirFotos = join(raiz, "scripts", "fotos-muestra");
const fotos = readdirSync(dirFotos).filter((f) => f.endsWith(".jpg")).sort();

const TIPOS = ["Router", "Switch", "OLT", "Antena", "Sectorial", "ONU", "Servidor", "UPS", "Radio PTP", "AP", "CPE", "Mikrotik hAP"];
const MARCAS = ["MikroTik", "Ubiquiti", "V-SOL", "Cambium", "TP-Link", "Huawei", "HP", "APC"];
const NOTAS = [
  null,
  "Revisar firmware",
  "Instalado en mástil",
  "Pendiente de etiquetar",
  "Con respaldo de configuración",
  "Alimentación PoE",
  "Cambiar cable de red",
  "Garantía vigente",
  "Monitoreado en Zabbix",
];

const azar = (arr) => arr[Math.floor(Math.random() * arr.length)];
const ipAzar = () => `192.168.${azar([31, 36, 115, 150])}.${2 + Math.floor(Math.random() * 250)}`;

const usuarios = LAB_USUARIOS.split(",").map((par) => {
  const i = par.indexOf(":");
  return { email: par.slice(0, i).trim(), password: par.slice(i + 1) };
});

let totalEquipos = 0;
let totalFotos = 0;
const inicio = Date.now();

for (const [n, u] of usuarios.entries()) {
  const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false },
  });

  const { data: sesion, error: errLogin } = await supabase.auth.signInWithPassword(u);
  if (errLogin) {
    console.error(`✗ ${u.email}: no pudo iniciar sesión (${errLogin.message})`);
    process.exitCode = 1;
    continue;
  }
  const uid = sesion.user.id;

  const { count } = await supabase
    .from("equipos")
    .select("id", { count: "exact", head: true })
    .eq("creado_por", uid);
  if (count > 0) {
    console.log(`· ${u.email}: ya tiene ${count} equipos, se salta.`);
    await supabase.auth.signOut();
    continue;
  }

  const { data: ubicaciones } = await supabase.from("ubicaciones").select("id");
  const ids = ubicaciones.map((x) => x.id);

  // Equipos, en lotes de 100
  const creados = [];
  for (let desde = 0; desde < EQUIPOS_POR_USUARIO; desde += 100) {
    const lote = [];
    for (let i = desde; i < Math.min(desde + 100, EQUIPOS_POR_USUARIO); i++) {
      lote.push({
        nombre: `${azar(TIPOS)} ${azar(MARCAS)} U${n + 1}-${String(i + 1).padStart(3, "0")}`,
        ip: Math.random() < 0.9 ? ipAzar() : null,
        notas: azar(NOTAS),
        ubicacion_id: Math.random() < 0.95 ? azar(ids) : null,
      });
    }
    const { data, error } = await supabase.from("equipos").insert(lote).select("id");
    if (error) throw new Error(`${u.email}: ${error.message}`);
    creados.push(...data.map((x) => x.id));
  }
  totalEquipos += creados.length;

  // Fotos: se suben a <uid>/<equipo>/... y se enlazan al equipo
  let subidas = 0;
  for (const equipoId of creados.slice(0, FOTOS_POR_USUARIO)) {
    const archivo = fotos[(equipoId + n) % fotos.length];
    const ruta = `${uid}/${equipoId}/${Date.now()}.jpg`;
    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(ruta, readFileSync(join(dirFotos, archivo)), { contentType: "image/jpeg" });
    if (error) throw new Error(`${u.email}: subir ${archivo}: ${error.message}`);
    const { error: errUpd } = await supabase.from("equipos").update({ foto_path: ruta }).eq("id", equipoId);
    if (errUpd) throw new Error(`${u.email}: enlazar foto: ${errUpd.message}`);
    subidas++;
  }
  totalFotos += subidas;

  console.log(`✓ ${u.email}: ${creados.length} equipos, ${subidas} fotos`);
  await supabase.auth.signOut();
}

console.log(`\nListo: ${totalEquipos} equipos y ${totalFotos} fotos en ${((Date.now() - inicio) / 1000).toFixed(1)} s.`);
