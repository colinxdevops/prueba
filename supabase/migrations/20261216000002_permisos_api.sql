-- Los proyectos nuevos de Supabase ya no dan permisos automáticos a los roles
-- de la API sobre tablas nuevas: sin esto, PostgREST responde
-- "permission denied for table ...", aunque RLS tenga políticas.
--
-- GRANT decide QUÉ operaciones puede intentar cada rol; RLS decide QUÉ FILAS.
-- anon no recibe nada: sin sesión no se ve ni se toca nada.

grant select, insert                 on public.ubicaciones to authenticated;
grant select, insert, update, delete on public.equipos     to authenticated;

grant all on public.ubicaciones, public.equipos to service_role;
