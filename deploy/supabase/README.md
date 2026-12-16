# Supabase self-hosted en la VM 150

Cómo se levantó el destino de la migración (2026-12-16). Usuario de la VM: `eduxdev`.

## Pasos

```
cd ~
git clone --depth 1 https://github.com/supabase/supabase
mkdir supabase-lab
cp -r supabase/docker/* supabase-lab/
cp supabase/docker/.env.example supabase-lab/.env      # ¡con destino! (ver problemas)
cd supabase-lab
bash ~/sitio-lab/deploy/supabase/generar-secretos.sh   # una sola vez, antes del primer up
docker compose pull
docker compose up -d
docker compose ps                                      # todos healthy
```

Studio: `http://192.168.150.50:8000` (solo LAN), usuario `admin` y la `DASHBOARD_PASSWORD` del `.env`.

## Comprobar la API (en la VM)

```
ANON=$(grep '^ANON_KEY=' .env | cut -d= -f2-)
curl -s -o /dev/null -w "auth %{http_code}\n"    http://localhost:8000/auth/v1/health -H "apikey: $ANON"   # 200
curl -s -o /dev/null -w "storage %{http_code}\n" http://localhost:8000/storage/v1/bucket -H "apikey: $ANON" # 200
curl -s -o /dev/null -w "sin llave %{http_code}\n" http://localhost:8000/rest/v1/                           # 401
curl -s http://localhost:8000/rest/v1/no_existe -H "apikey: $ANON"; echo                                   # JSON: tabla no encontrada
```

`/rest/v1/` (la raíz) con la llave anon da **403**: las versiones recientes no le dan a
`anon` la descripción de la API. No es un error; el sitio nunca usa esa ruta.

## Versión usada

El compose actual usa **Envoy** (contenedor `supabase-envoy`, puerto 8000) en lugar de Kong.
Imágenes: Postgres 17.6.1.136, GoTrue v2.199.0, Realtime v2.177.1, Storage v1.98.7, PostgREST v14.18.

## Problemas que salieron (y cómo se resolvieron)

| Síntoma | Causa | Solución |
|---|---|---|
| `cp: falta el fichero de destino` | Se escribió `cp .env.example` sin destino | `cp supabase/docker/.env.example supabase-lab/.env` |
| nano: `Error opening terminal: xterm-kitty` | La VM no conoce la terminal kitty | `TERM=xterm-256color nano .env` (o `sudo apt install kitty-terminfo`) |
| `supabase-db` **unhealthy**, avisos `POSTGRES_DB / PORT / HOST variable is not set` | El `.env` no traía el contenido del ejemplo | `docker compose down -v`, `sudo rm -rf volumes/db/data`, volver a copiar el `.env.example` |
| Todas las credenciales **seguían de defecto** | Se levantó sin cambiar los secretos | `down -v` + borrar `volumes/db/data` + `generar-secretos.sh` + `up -d` |

La contraseña de Postgres queda fija al crear `volumes/db/data`: cambiarla en el `.env`
después no sirve, hay que borrar ese volumen (en el laboratorio no hay datos que perder).
