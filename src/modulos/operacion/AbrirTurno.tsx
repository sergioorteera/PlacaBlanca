import { type FormEvent, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { abrirTurno } from "@/data/repositorios/turnos";
import { useSesion } from "@/modulos/acceso/sesion";
import { Aviso, Boton, Campo, Tarjeta, claseEntrada, mensajeError, numeroDe } from "@/ui/componentes";

/** Para operar hay que abrir turno con la base en efectivo que hay en el cajón. */
export function AbrirTurno() {
  const sesion = useSesion();
  const qc = useQueryClient();
  const [base, setBase] = useState("0");
  const valor = numeroDe(base);
  const invalido = valor == null || !Number.isInteger(valor) || valor < 0;
  const abrir = useMutation({
    mutationFn: () => abrirTurno(sesion, valor ?? 0),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["turno-abierto"] }),
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!invalido) abrir.mutate();
  }

  return (
    <div className="max-w-md">
      <Tarjeta titulo="Abrir turno">
        <p className="mb-4 text-sm text-slate-600">
          Para registrar entradas y salidas abra su turno. Indique el efectivo con el que empieza la caja.
        </p>
        <form onSubmit={enviar}>
          <Campo
            etiqueta="Base inicial en efectivo"
            error={invalido ? "Escriba un valor en pesos" : undefined}
          >
            <input
              className={claseEntrada}
              type="number"
              min={0}
              step={1}
              value={base}
              onChange={(e) => setBase(e.target.value)}
              autoFocus
            />
          </Campo>
          <Boton type="submit" disabled={invalido || abrir.isPending}>
            Abrir turno
          </Boton>
        </form>
        {abrir.error && <Aviso tipo="error">{mensajeError(abrir.error)}</Aviso>}
      </Tarjeta>
    </div>
  );
}
