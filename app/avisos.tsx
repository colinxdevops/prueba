const MENSAJES: Record<string, string> = {
  creado: "Equipo creado.",
  guardado: "Cambios guardados.",
  borrado: "Equipo borrado.",
  creada: "Ubicación creada.",
};

/** Muestra ?error= u ?ok= que dejan las Server Actions al redirigir. */
export async function Avisos({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { error, ok } = await searchParams;
  if (typeof error === "string") {
    return (
      <p className="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
        {error}
      </p>
    );
  }
  if (typeof ok === "string" && MENSAJES[ok]) {
    return (
      <p className="mb-4 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
        {MENSAJES[ok]}
      </p>
    );
  }
  return null;
}
