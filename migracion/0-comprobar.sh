#!/usr/bin/env bash
# Paso 0 (antes de la ventana, no cambia nada): prueba las 4 credenciales de
# .env.migracion. En el ensayo del 2026-12-16 fallaron dos de ellas en plena
# ventana o justo antes (contraseña de la nube y LOCAL_SECRET_KEY); con esto
# salen antes de congelar nada.
source "$(dirname "$0")/comun.sh"
fallos=0
ok()  { echo "  ✓ $*"; }
mal() { echo "  ✗ $*" >&2; fallos=$((fallos + 1)); }

paso "Herramientas"
v=$(pg_dump --version | grep -oE '[0-9]+' | head -1)
[[ "$v" -ge 17 ]] && ok "pg_dump $v" || mal "pg_dump $v: hace falta 17 o más (sudo apt install postgresql-client)"

paso "Nube: base de datos (NUBE_DB_URL)"
usuario=$(sed -E 's#^[a-z]+://([^:]+):.*#\1#' <<<"$NUBE_DB_URL")
[[ "$usuario" == postgres.* ]] || mal "el usuario es '$usuario': con el pooler debe ser postgres.<ref>"
if n=$(psql_nube -tA -c "select count(*) from public.equipos" 2>&1); then
  ok "conecta; equipos en la nube: $n"
else
  mal "no conecta: $(tail -1 <<<"$n")"
  echo "    Revisa la contraseña de la BASE (no la de tu cuenta). Sin corchetes y sin @ # / : ? %" >&2
fi

paso "Nube: Storage (NUBE_SECRET_KEY)"
c=$(curl -s -o /dev/null -w '%{http_code}' "$NUBE_URL/storage/v1/bucket/$BUCKET" \
  -H "apikey: $NUBE_SECRET_KEY" -H "Authorization: Bearer $NUBE_SECRET_KEY")
[[ "$c" == 200 ]] && ok "bucket $BUCKET visible" || mal "HTTP $c al leer el bucket de la nube"

paso "Local: base de datos (contenedor $LOCAL_DB_CONTAINER)"
psql_local -tA -c "select 1" >/dev/null 2>&1 && ok "responde" || mal "no responde (¿docker compose ps?)"

paso "Local: Storage (LOCAL_SECRET_KEY)"
puntos=$(tr -cd . <<<"$LOCAL_SECRET_KEY" | wc -c)
if [[ "$LOCAL_SECRET_KEY" != eyJ* || "$puntos" -ne 2 ]]; then
  mal "no parece un JWT (empieza con '${LOCAL_SECRET_KEY:0:3}', $puntos puntos). Va la SERVICE_ROLE_KEY del .env de Supabase, sin comillas"
fi
c=$(curl -s -o /dev/null -w '%{http_code}' "$LOCAL_URL/storage/v1/bucket" \
  -H "apikey: $LOCAL_SECRET_KEY" -H "Authorization: Bearer $LOCAL_SECRET_KEY")
[[ "$c" == 200 ]] && ok "Storage local acepta la llave" || mal "HTTP $c en Storage local"

echo
if (( fallos )); then echo "✗ $fallos problema(s). Corrígelos antes de congelar la nube." >&2; exit 1; fi
echo "✓ Todo listo. Siguiente: ./1-preparar-local.sh (si no se ha hecho) y luego la ventana."
