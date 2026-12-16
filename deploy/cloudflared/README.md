# Túnel de Cloudflare para la VM 150

Dos subdominios en el **mismo túnel** (cloudflared corre en la VM 150, sin abrir puertos):

| Subdominio | Va a | Para qué |
|---|---|---|
| `lab.moonsystem.site` | `http://localhost:3000` | El sitio (Next.js) |
| `api-lab.moonsystem.site` | `http://localhost:8000` (Kong de Supabase), **solo ciertas rutas** | Lo que el navegador necesita: Realtime y fotos |

## Por qué hace falta `api-lab`

El servidor de Next habla con Supabase por la LAN, pero **el navegador también**
se conecta directo a Supabase en dos casos:

- **Realtime**: WebSocket a `/realtime/v1/websocket`.
- **Fotos**: URLs firmadas de `/storage/v1/object/sign/...`.

Desde fuera de la oficina (datos del celular) `192.168.150.50:8000` no existe, así
que esas dos cosas fallarían. En la nube no pasa porque `*.supabase.co` es público.

## Studio NO se publica

Kong sirve Studio en `/` del mismo puerto 8000. Por eso `api-lab` deja pasar **solo**
las rutas de la API y todo lo demás responde 404:

| Ruta | ¿Pública? |
|---|---|
| `/rest/v1/`, `/auth/v1/`, `/storage/v1/`, `/realtime/v1/` | Sí (protegidas por la llave + RLS) |
| `/` (Studio), `/pg/` (pg-meta), `/functions/v1/`, `/analytics/` | **No** → 404 |

Studio sigue accesible solo en la LAN: `http://192.168.150.50:8000`.

## Opción A: túnel administrado desde el panel (recomendado)

Zero Trust → Networks → Tunnels → Create tunnel → *Cloudflared* → nombre `lab`.
Instalar el conector en la VM con el comando que da el panel
(`sudo cloudflared service install <token>`).

En **Public Hostnames**, en este orden (gana la primera que coincide):

| # | Subdomain | Domain | Path | Service |
|---|---|---|---|---|
| 1 | `lab` | `moonsystem.site` | *(vacío)* | `HTTP` · `localhost:3000` |
| 2 | `api-lab` | `moonsystem.site` | `^/(rest\|auth\|storage\|realtime)/v1/` | `HTTP` · `localhost:8000` |
| 3 | `api-lab` | `moonsystem.site` | *(vacío)* | `HTTP_STATUS` · `404` |

## Opción B: túnel con archivo de configuración

Ver [`config.yml`](config.yml): mismas reglas en formato YAML.

## Ajustes en Supabase self-hosted (`supabase/docker/.env`)

```
SUPABASE_PUBLIC_URL=https://api-lab.moonsystem.site
API_EXTERNAL_URL=https://api-lab.moonsystem.site
SITE_URL=https://lab.moonsystem.site
DISABLE_SIGNUP=true          # /auth/v1 queda en internet: que nadie pueda registrarse
```

## Comprobar

Desde fuera de la red (datos del celular):

```
curl -s -o /dev/null -w "%{http_code}\n" https://api-lab.moonsystem.site/            # 404 (Studio oculto)
curl -s -o /dev/null -w "%{http_code}\n" https://api-lab.moonsystem.site/rest/v1/    # 401 (pide llave)
curl -s -o /dev/null -w "%{http_code}\n" https://api-lab.moonsystem.site/auth/v1/health -H "apikey: <ANON_KEY>"   # 200
```
