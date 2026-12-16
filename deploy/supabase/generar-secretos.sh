#!/usr/bin/env bash
# Pone secretos propios en el .env de Supabase self-hosted (VM 150).
#
# Uso, dentro de la carpeta del docker compose de Supabase (~/supabase-lab):
#   cp ../supabase/docker/.env.example .env     # el .env debe traer TODO el ejemplo
#   bash generar-secretos.sh
#   docker compose up -d
#
# ⚠️ Correrlo UNA sola vez, y ANTES del primer `docker compose up`:
#   - La contraseña de Postgres se fija al crear el volumen de la base. Si la base
#     ya arrancó con la de defecto: `docker compose down -v` y `sudo rm -rf volumes/db/data`.
#   - Correrlo dos veces cambia JWT_SECRET: las llaves que ya copiaste
#     (ANON_KEY en el sitio, SERVICE_ROLE_KEY en la migración) dejan de servir.
#
# Guarda el .env de antes en .env.original. Nunca imprime los secretos.
set -euo pipefail

[[ -f .env ]] || { echo "No hay .env en $(pwd). Copia primero el .env.example." >&2; exit 1; }
grep -q '^POSTGRES_DB=' .env || { echo "El .env no trae el ejemplo completo (falta POSTGRES_DB)." >&2; exit 1; }
if [[ -f .env.original ]]; then
  echo "Ya existe .env.original: este script ya se corrió. No lo repito (cambiaría las llaves)." >&2
  exit 1
fi
cp .env .env.original
chmod 600 .env .env.original

gen() { openssl rand -hex "$1"; }
b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }

JWT_SECRET=$(gen 32)
# JWT HS256 firmado con JWT_SECRET, válido 10 años (así lo espera Supabase self-hosted)
jwt() {
  local h p s ahora
  ahora=$(date +%s)
  h=$(printf '{"alg":"HS256","typ":"JWT"}' | b64url)
  p=$(printf '{"role":"%s","iss":"supabase","iat":%d,"exp":%d}' "$1" "$ahora" $((ahora + 10*365*24*3600)) | b64url)
  s=$(printf '%s.%s' "$h" "$p" | openssl dgst -sha256 -hmac "$JWT_SECRET" -binary | b64url)
  echo "$h.$p.$s"
}
poner() { if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi; }

poner POSTGRES_PASSWORD "$(gen 24)"
poner JWT_SECRET "$JWT_SECRET"
poner ANON_KEY "$(jwt anon)"
poner SERVICE_ROLE_KEY "$(jwt service_role)"
poner DASHBOARD_USERNAME admin
poner DASHBOARD_PASSWORD "$(gen 16)"
poner SECRET_KEY_BASE "$(gen 32)"
poner VAULT_ENC_KEY "$(gen 16)"
poner PG_META_CRYPTO_KEY "$(gen 16)"
poner LOGFLARE_PUBLIC_ACCESS_TOKEN "$(gen 24)"
poner LOGFLARE_PRIVATE_ACCESS_TOKEN "$(gen 24)"

# Publicación por el túnel (ver deploy/cloudflared/README.md)
poner SUPABASE_PUBLIC_URL https://api-lab.moonsystem.site
poner API_EXTERNAL_URL https://api-lab.moonsystem.site
poner SITE_URL https://lab.moonsystem.site
poner DISABLE_SIGNUP true   # /auth/v1 queda en internet: que nadie pueda registrarse

# Comprobación: cada variable debe ser distinta a la del ejemplo
for v in POSTGRES_PASSWORD JWT_SECRET ANON_KEY SERVICE_ROLE_KEY DASHBOARD_PASSWORD \
         SECRET_KEY_BASE VAULT_ENC_KEY PG_META_CRYPTO_KEY \
         LOGFLARE_PUBLIC_ACCESS_TOKEN LOGFLARE_PRIVATE_ACCESS_TOKEN; do
  a=$(grep "^$v=" .env.original | cut -d= -f2- || true)
  b=$(grep "^$v=" .env | cut -d= -f2-)
  [[ "$a" != "$b" ]] && echo "  $v: cambiado" || echo "  $v: ⚠️ SIGUE DE DEFECTO"
done
echo "Listo. Ahora: docker compose up -d"
