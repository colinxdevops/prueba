export function CamposEquipo({
  ubicaciones,
  valores,
}: {
  ubicaciones: { id: number; nombre: string }[];
  valores?: { nombre: string; ip: string | null; notas: string | null; ubicacion_id: number | null };
}) {
  return (
    <>
      <label className="block text-sm">
        Nombre *
        <input name="nombre" required defaultValue={valores?.nombre} className="campo mt-1" />
      </label>
      <label className="block text-sm">
        IP
        <input name="ip" defaultValue={valores?.ip ?? ""} placeholder="192.168.150.50" className="campo mt-1 font-mono" />
      </label>
      <label className="block text-sm">
        Ubicación
        <select name="ubicacion_id" defaultValue={valores?.ubicacion_id ?? ""} className="campo mt-1">
          <option value="">Sin ubicación</option>
          {ubicaciones.map((u) => (
            <option key={u.id} value={u.id}>{u.nombre}</option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        Notas
        <textarea name="notas" rows={3} defaultValue={valores?.notas ?? ""} className="campo mt-1" />
      </label>
      <label id="foto" className="block scroll-mt-4 text-sm">
        Foto (JPG, PNG o WebP, máx. 5 MB)
        <input name="foto" type="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block w-full text-sm" />
      </label>
    </>
  );
}
