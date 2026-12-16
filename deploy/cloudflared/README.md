# Túnel de Cloudflare para la VM 150

Dos subdominios en el **mismo túnel** (cloudflared corre en la VM 150, sin abrir puertos):

| Subdominio | Va a | Para qué |
|---|---|---|
| `lab.moonsystem.site` | `http://localhost:3000` | El sitio (Next.js) |
| `api-lab.moonsystem.site` | `http://localhost:8000` (Envoy, la puerta de entrada de Supabase), **solo ciertas rutas** | Lo que el navegador necesita: Realtime y fotos |

## Por qué hace falta `api-lab`

El servidor de Next habla con Supabase por la LAN, pero **el navegador también**
se conecta directo a Supabase en dos casos:

- **Realtime**: WebSocket a `/realtime/v1/websocket`.
- **Fotos**: URLs firmadas de `/storage/v1/object/sign/...`.

Desde fuera de la oficina (datos del celular) `192.168.150.50:8000` no existe, así
que esas dos cosas fallarían. En la nube no pasa porque `*.supabase.co` es público.

## Studio NO se publica

Envoy sirve Studio en `/` del mismo puerto 8000. Por eso `api-lab` deja pasar **solo**
las rutas de la API y todo lo demás responde 404:

| Ruta | ¿Pública? |
|---|---|
| `/rest/v1/`, `/auth/v1/`, `/storage/v1/`, `/realtime/v1/` | Sí (protegidas por la llave + RLS) |
| `/` (Studio), `/pg/` (pg-meta), `/functions/v1/`, `/analytics/` | **No** → 404 |

Studio sigue accesible solo en la LAN: `http://192.168.150.50:8000`.

## Opción A: túnel administrado desde el panel (recomendado)

Zero Trust → Networks → Tunnels → Create tunnel → *Cloudflared* → nombre `lab-vm150`
(así quedó en el ensayo).

En la VM, instalar el paquete desde el repositorio de Cloudflare:

```
sudo mkdir -p --mode=0755 /usr/share/keyrings
curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
echo 'deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main' | sudo tee /etc/apt/sources.list.d/cloudflared.list
sudo apt-get update && sudo apt-get install cloudflared
```

Hasta aquí `systemctl status cloudflared` dice *Unit could not be found*: es normal. El
servicio se crea con el comando del panel (el token se pega **solo en la VM**, nunca en un chat):

```
sudo cloudflared service install <token>
sudo systemctl status cloudflared --no-pager     # active (running); en el panel: HEALTHY
```

En la pestaña **Routes** del túnel (antes *Public Hostnames*; cada una sale como
*Published application*), en este orden (gana la primera que coincide). Al guardarlas,
Cloudflare crea solo los CNAME `lab` y `api-lab` → `<id-del-túnel>.cfargotunnel.com` (proxied):

| # | Subdomain | Domain | Path | Service |
|---|---|---|---|---|
| 1 | `lab` | `moonsystem.site` | *(vacío)* | `HTTP` · `localhost:3000` |
| 2 | `api-lab` | `moonsystem.site` | `^/(rest\|auth\|storage\|realtime)/v1/` | `HTTP` · `localhost:8000` |
| 3 | `api-lab` | `moonsystem.site` | *(vacío)* | `HTTP_STATUS` · `404` |

En el ensayo solo se crearon la 1 y la 2: un túnel administrado desde el panel ya responde
404 a lo que no coincide con ninguna ruta. La 3 deja esa regla explícita.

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

En el navegador del celular, `https://api-lab.moonsystem.site/auth/v1/health` sin llave
muestra `Unauthorized`: eso ya prueba que el túnel llega a Supabase.

Si `curl` da **`000`** (no conectó) pero el celular con datos sí responde, es la caché
DNS de la red que guardó el "no existe" de antes de crear las rutas: esperar unos minutos
o `sudo resolvectl flush-caches`. Comprobar con `dig +short api-lab.moonsystem.site @1.1.1.1`.
