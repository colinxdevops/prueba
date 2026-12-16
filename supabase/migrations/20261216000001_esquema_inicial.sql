-- Laboratorio: ensayo de migración Supabase nube → self-hosted
-- Esquema inicial: ubicaciones → equipos, con RLS, Storage y Realtime.

-- ============ Tablas ============

create table public.ubicaciones (
  id          bigint generated always as identity primary key,
  nombre      text not null unique check (length(trim(nombre)) > 0),
  descripcion text,
  creado_en   timestamptz not null default now()
);

create table public.equipos (
  id            bigint generated always as identity primary key,
  nombre        text not null check (length(trim(nombre)) > 0),
  ip            inet,
  notas         text,
  ubicacion_id  bigint references public.ubicaciones (id) on delete set null,
  foto_path     text,                      -- ruta dentro del bucket fotos-equipos
  creado_por    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  creado_en     timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create index equipos_ubicacion_id_idx on public.equipos (ubicacion_id);
create index equipos_creado_por_idx   on public.equipos (creado_por);
create index equipos_creado_en_idx    on public.equipos (creado_en desc);

-- actualizado_en automático
create or replace function public.tocar_actualizado_en()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;

create trigger equipos_actualizado_en
before update on public.equipos
for each row execute function public.tocar_actualizado_en();

-- ============ RLS ============
-- Reglas del laboratorio:
--   * anon no ve nada.
--   * Cualquier usuario autenticado ve todas las ubicaciones y equipos.
--   * Cada quien solo edita / borra los equipos que creó (esto es lo que
--     se verifica después de migrar: "RLS sigue filtrando").
--   * Ubicaciones: cualquier autenticado puede crear; nadie edita/borra
--     desde la app (se administran en Studio).

alter table public.ubicaciones enable row level security;
alter table public.equipos     enable row level security;

create policy "ubicaciones: autenticados leen"
  on public.ubicaciones for select to authenticated using (true);

create policy "ubicaciones: autenticados crean"
  on public.ubicaciones for insert to authenticated with check (true);

create policy "equipos: autenticados leen"
  on public.equipos for select to authenticated using (true);

create policy "equipos: crear como uno mismo"
  on public.equipos for insert to authenticated
  with check (creado_por = (select auth.uid()));

create policy "equipos: editar solo los propios"
  on public.equipos for update to authenticated
  using (creado_por = (select auth.uid()))
  with check (creado_por = (select auth.uid()));

create policy "equipos: borrar solo los propios"
  on public.equipos for delete to authenticated
  using (creado_por = (select auth.uid()));

-- ============ Storage ============
-- Bucket privado; las fotos se ven con URLs firmadas.
-- Ruta: <uid del dueño>/<id del equipo>/<archivo>

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-equipos', 'fotos-equipos', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "fotos: autenticados leen"
  on storage.objects for select to authenticated
  using (bucket_id = 'fotos-equipos');

create policy "fotos: subir en su carpeta"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-equipos'
              and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "fotos: reemplazar en su carpeta"
  on storage.objects for update to authenticated
  using (bucket_id = 'fotos-equipos'
         and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "fotos: borrar en su carpeta"
  on storage.objects for delete to authenticated
  using (bucket_id = 'fotos-equipos'
         and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ============ Realtime ============

alter publication supabase_realtime add table public.equipos, public.ubicaciones;
