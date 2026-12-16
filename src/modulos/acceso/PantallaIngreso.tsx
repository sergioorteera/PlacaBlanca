import { type FormEvent, useState } from "react";
import { Aviso, Boton, Campo, Entrada, claseEntrada, mensajeError } from "@/ui/componentes";
import { useIniciarSesion } from "./sesion";

export function MarcoAcceso({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center overflow-auto bg-slate-800 p-4">
      {/* El nombre hecho placa: blanca, con borde negro, como las del servicio público. */}
      <div
        aria-hidden
        className="mb-8 flex h-[5.5rem] w-[15rem] flex-col items-center justify-center rounded-[10px] border-[3px] border-slate-900 bg-white font-placa leading-none font-bold text-slate-900 shadow-[inset_0_0_0_2px_white,inset_0_0_0_4px_rgb(23_30_27/0.25),0_0_0_1px_rgb(255_255_255/0.4)]"
      >
        <span className="text-[2.75rem] tracking-[0.14em]">PLACA</span>
        <span className="mt-0.5 text-[0.9375rem] tracking-[0.5em]">BLANCA</span>
      </div>
      <div className="w-full max-w-sm rounded-xl bg-white p-8 shadow-[0_24px_48px_-12px_rgb(0_0_0/0.45)]">
        <h1 className="mb-5 text-lg font-bold text-slate-900">{titulo}</h1>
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
      <form onSubmit={enviar}>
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
        <Boton
          type="submit"
          className="mt-2 w-full py-2.5"
          disabled={!usuario || !clave || ingresar.isPending}
        >
          {ingresar.isPending ? "Verificando…" : "Ingresar"}
        </Boton>
        {ingresar.error && <Aviso tipo="error">{mensajeError(ingresar.error)}</Aviso>}
      </form>
    </MarcoAcceso>
  );
}
