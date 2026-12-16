"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

// Escucha cambios en equipos/ubicaciones por Realtime y refresca la página.
// La URL y la llave llegan como props desde el servidor (no se incrustan al
// compilar), así que al cambiar de base solo hay que reiniciar el contenedor.
export function EnVivo({ url, llave }: { url: string; llave: string }) {
  const router = useRouter();
  const [estado, setEstado] = useState("conectando");
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const supabase = createBrowserClient(url, llave);
    const refrescar = () => {
      // Agrupa ráfagas de cambios en un solo refresco
      if (espera.current) clearTimeout(espera.current);
      espera.current = setTimeout(() => router.refresh(), 300);
    };

    const canal = supabase
      .channel("cambios-laboratorio")
      .on("postgres_changes", { event: "*", schema: "public", table: "equipos" }, refrescar)
      .on("postgres_changes", { event: "*", schema: "public", table: "ubicaciones" }, refrescar)
      .subscribe((status) => setEstado(status));

    return () => {
      if (espera.current) clearTimeout(espera.current);
      supabase.removeChannel(canal);
    };
  }, [url, llave, router]);

  const conectado = estado === "SUBSCRIBED";
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs text-zinc-500"
      title={`Realtime: ${estado}`}
    >
      <span className={`h-2 w-2 rounded-full ${conectado ? "bg-emerald-500" : "bg-amber-500"}`} />
      {conectado ? "En vivo" : "Conectando…"}
    </span>
  );
}
