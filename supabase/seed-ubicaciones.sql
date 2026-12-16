-- Ubicaciones de prueba del laboratorio (no dependen de usuarios)
insert into public.ubicaciones (nombre, descripcion) values
  ('Oficina Cachi',      'Oficina principal, rack de servidores'),
  ('Nodo Centro',        'Torre en el centro del pueblo'),
  ('Nodo Cerro Alto',    'Repetidora en el cerro'),
  ('Nodo La Presa',      'Sectoriales hacia la presa'),
  ('Caseta OLT',         'Gabinete de la OLT GPON'),
  ('Bodega',             'Equipos en almacén'),
  ('Cliente empresarial','Equipos instalados en clientes de IP fija'),
  ('Torre Norte',        'Enlace punto a punto norte')
on conflict (nombre) do nothing;
