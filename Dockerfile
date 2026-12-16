# Imagen del sitio del laboratorio (Next.js en modo standalone).
#
# La imagen NO lleva la URL ni las llaves de Supabase: se leen del entorno
# al arrancar (ver lib/supabase/config.ts). Así la misma imagen sirve para
# la nube y para el self-hosted; cambiar de base = cambiar .env y reiniciar.

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.23.0 && pnpm --version

# ---------- dependencias ----------
FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# ---------- compilación ----------
FROM base AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Variables de relleno solo para compilar: el prerender no llama a Supabase
# (todo lo que la usa está detrás de <Suspense>), pero el módulo de config
# no debe fallar si alguien lo importa en tiempo de build.
RUN SUPABASE_URL=http://compilando.invalid SUPABASE_PUBLISHABLE_KEY=compilando pnpm build

# ---------- ejecución ----------
FROM node:24-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN groupadd -r app && useradd -r -g app app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
