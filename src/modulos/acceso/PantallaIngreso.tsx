import { type FormEvent, useState } from "react";
import { Aviso, Boton, Campo, Entrada, claseEntrada, mensajeError } from "@/ui/componentes";
import { useIniciarSesion } from "./sesion";

export function MarcoAcceso({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center bg-slate-800 p-4">
      <div className="w-full max-w-sm rounded-lg bg-white p-8 shadow-xl">
        <div className="mb-1 text-center text-2xl font-bold text-marca">PlacaBlanca</div>
        <h1 className="mb-6 text-center text-sm text-slate-500">{titulo}</h1>
        {children}
      </div>
    </div>
  );
}

export function PantallaIngreso({ aviso }: { aviso?: string }) {
  const [usuario, setUsuario] = useState("");
  const [clave, setClave] = useState("");
  const ingresar = useIniciarSesion();

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    ingresar.mutate({ usuario, clave }, { onError: () => setClave("") });
  };

  return (
    <MarcoAcceso titulo="Inicie sesión para continuar">
      {aviso && !ingresar.error && <Aviso tipo="exito">{aviso}</Aviso>}
      <form onSubmit={enviar} className="mt-3">
        <Campo etiqueta="Usuario">
          <Entrada
            maxLength={30}
            className={claseEntrada}
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            autoFocus
            autoComplete="username"
          />
        </Campo>
        <Campo etiqueta="Clave">
          <Entrada
            maxLength={64}
            type="password"
            className={claseEntrada}
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            autoComplete="current-password"
          />
        </Campo>
        <Boton type="submit" className="mt-2 w-full" disabled={!usuario || !clave || ingresar.isPending}>
          {ingresar.isPending ? "Verificando…" : "Ingresar"}
        </Boton>
        {ingresar.error && <Aviso tipo="error">{mensajeError(ingresar.error)}</Aviso>}
      </form>
    </MarcoAcceso>
  );
}
