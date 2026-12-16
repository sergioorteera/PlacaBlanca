import { type FormEvent, useState } from "react";
import { cambiarMiClave } from "@/data/repositorios/usuarios";
import {
  AccionesDialogo,
  Aviso,
  Boton,
  Campo,
  Dialogo,
  Entrada,
  claseEntrada,
  mensajeError,
} from "@/ui/componentes";
import { useMutation } from "@tanstack/react-query";
import { useSesion } from "./sesion";

export function DialogoCambiarClave({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const sesion = useSesion();
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const cambiar = useMutation({ mutationFn: () => cambiarMiClave(sesion, actual, nueva) });

  const cerrar = () => {
    setActual("");
    setNueva("");
    setConfirmacion("");
    cambiar.reset();
    onCerrar();
  };
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    cambiar.mutate();
  };
  const noCoinciden = confirmacion.length > 0 && nueva !== confirmacion;

  return (
    <Dialogo titulo="Cambiar mi clave" abierto={abierto} onCerrar={cerrar}>
      {cambiar.isSuccess ? (
        <>
          <Aviso tipo="exito">Su clave quedó cambiada.</Aviso>
          <AccionesDialogo>
            <Boton onClick={cerrar}>Listo</Boton>
          </AccionesDialogo>
        </>
      ) : (
        <form onSubmit={enviar}>
          <Campo etiqueta="Clave actual">
            <Entrada
              maxLength={64}
              type="password"
              className={claseEntrada}
              value={actual}
              onChange={(e) => setActual(e.target.value)}
              autoFocus
            />
          </Campo>
          <Campo etiqueta="Clave nueva (mínimo 4 caracteres)">
            <Entrada
              maxLength={64}
              type="password"
              className={claseEntrada}
              value={nueva}
              onChange={(e) => setNueva(e.target.value)}
            />
          </Campo>
          <Campo etiqueta="Repita la clave nueva" error={noCoinciden ? "Las claves no coinciden" : undefined}>
            <Entrada
              maxLength={64}
              type="password"
              className={claseEntrada}
              value={confirmacion}
              onChange={(e) => setConfirmacion(e.target.value)}
            />
          </Campo>
          {cambiar.error && <Aviso tipo="error">{mensajeError(cambiar.error)}</Aviso>}
          <AccionesDialogo>
            <Boton type="button" variante="secundario" onClick={cerrar}>
              Cancelar
            </Boton>
            <Boton
              type="submit"
              disabled={!actual || nueva.length < 4 || nueva !== confirmacion || cambiar.isPending}
            >
              Cambiar clave
            </Boton>
          </AccionesDialogo>
        </form>
      )}
    </Dialogo>
  );
}
