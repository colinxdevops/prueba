import { Suspense } from "react";
import { iniciarSesion } from "../acciones";
import { Avisos } from "../avisos";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="mx-auto mt-12 max-w-sm">
      <h1 className="mb-1 text-xl font-semibold">Iniciar sesión</h1>
      <p className="mb-6 text-sm text-zinc-500">Solo usuarios del laboratorio.</p>
      <Suspense fallback={null}>
        <Avisos searchParams={searchParams} />
      </Suspense>
      <form action={iniciarSesion} className="tarjeta space-y-3">
        <label className="block text-sm">
          Correo
          <input name="email" type="email" required autoComplete="email" className="campo mt-1" />
        </label>
        <label className="block text-sm">
          Contraseña
          <input name="password" type="password" required autoComplete="current-password" className="campo mt-1" />
        </label>
        <button className="boton w-full">Entrar</button>
      </form>
    </div>
  );
}
