import { type FormEvent, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { abrirTurno } from "@/data/repositorios/turnos";
import { useSesion } from "@/modulos/acceso/sesion";
import { Aviso, Boton, Campo, Tarjeta, mensajeError, numeroDe } from "@/ui/componentes";
import { EntradaPesos } from "@/ui/entradas";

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
    <div>
      <Tarjeta titulo="Abrir turno">
        <p className="mb-4 text-sm text-slate-600">
          Para registrar entradas y salidas abra su turno. Todo lo que cobre queda a su nombre hasta que lo
          cierre.
        </p>
        <form onSubmit={enviar}>
          <Campo
            etiqueta="Base inicial en efectivo"
            ayuda="El dinero que hay en el cajón al empezar, por ejemplo el sencillo para dar cambio. Al cerrar se le suma a lo cobrado en efectivo."
            error={invalido ? "Escriba un valor en pesos" : undefined}
          >
            <EntradaPesos
              autoFocus
              valor={numeroDe(base)}
              onCambio={(n) => setBase(n == null ? "" : String(n))}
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
