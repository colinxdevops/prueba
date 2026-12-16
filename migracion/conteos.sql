-- Huella de la base para comparar nube vs local después de migrar.
-- Además de contar, saca un md5 del contenido de cada tabla: si una sola
-- celda cambia, el md5 no coincide.

-- Misma zona horaria y mismo formato en los dos lados, para poder hacer diff
set timezone = 'UTC';
\pset format unaligned
\pset footer off

select 'auth.users'        as tabla, count(*)::text as filas,
       md5(string_agg(id::text || coalesce(email,'') || coalesce(encrypted_password,''), ',' order by id)) as huella
  from auth.users
union all
select 'auth.identities', count(*)::text,
       md5(string_agg(user_id::text || provider || provider_id, ',' order by user_id, provider))
  from auth.identities
union all
select 'public.ubicaciones', count(*)::text,
       md5(string_agg(u::text, ',' order by u.id))
  from public.ubicaciones u
union all
select 'public.equipos', count(*)::text,
       md5(string_agg(e::text, ',' order by e.id))
  from public.equipos e
union all
select 'equipos con foto', count(*)::text, null
  from public.equipos where foto_path is not null
union all
select 'storage (fotos-equipos)', count(*)::text,
       md5(string_agg(name, ',' order by name))
  from storage.objects where bucket_id = 'fotos-equipos'
union all
select 'políticas RLS public', count(*)::text,
       md5(string_agg(tablename || ':' || policyname, ',' order by tablename, policyname))
  from pg_policies where schemaname = 'public'
union all
select 'tablas en Realtime', count(*)::text,
       string_agg(tablename, ',' order by tablename)
  from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'
order by 1;
