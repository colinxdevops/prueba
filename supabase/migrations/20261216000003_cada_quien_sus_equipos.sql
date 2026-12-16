-- Cada usuario solo VE sus propios equipos (antes veía todos y solo editaba los suyos).
-- Las fotos siguen la misma regla: solo se leen las de la carpeta propia (<uid>/...).
-- Las ubicaciones siguen siendo compartidas entre todos.

drop policy "equipos: autenticados leen" on public.equipos;

create policy "equipos: leer solo los propios"
  on public.equipos for select to authenticated
  using (creado_por = (select auth.uid()));

drop policy "fotos: autenticados leen" on storage.objects;

create policy "fotos: leer solo en su carpeta"
  on storage.objects for select to authenticated
  using (bucket_id = 'fotos-equipos'
         and (storage.foldername(name))[1] = (select auth.uid())::text);
