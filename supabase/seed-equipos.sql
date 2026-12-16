-- Equipos de prueba: 5 por cada usuario de auth.users que todavía no tenga equipos.
-- Sin fotos (se suben a mano desde el sitio).
-- Corre como postgres (Studio / SQL), así que se salta RLS; creado_por se pone explícito.

insert into public.equipos (nombre, ip, notas, ubicacion_id, creado_por, creado_en)
select
  (array['Router','Switch','OLT','Antena','Sectorial','ONU','Servidor','UPS','Radio PTP','AP','CPE','Mikrotik hAP'])[1 + floor(random() * 12)::int]
    || ' ' ||
  (array['MikroTik','Ubiquiti','V-SOL','Cambium','TP-Link','Huawei','HP','APC'])[1 + floor(random() * 8)::int]
    || ' U' || u.n || '-' || lpad(g::text, 3, '0'),
  case when random() < 0.9
       then ('192.168.' || (array[31,36,115,150])[1 + floor(random() * 4)::int] || '.' || (2 + floor(random() * 250)::int))::inet
  end,
  (array[null,'Revisar firmware','Instalado en mástil','Pendiente de etiquetar','Con respaldo de configuración',
         'Alimentación PoE','Cambiar cable de red','Garantía vigente','Monitoreado en Zabbix'])[1 + floor(random() * 9)::int],
  case when random() < 0.95
       then (select id from public.ubicaciones order by random() + g * 0 limit 1)
  end,
  u.id,
  now() - (random() * interval '180 days')
from (
  select id, row_number() over (order by created_at) as n
  from auth.users
  where not exists (select 1 from public.equipos e where e.creado_por = auth.users.id)
) u
cross join generate_series(1, 5) as g;
