/**
 * Anulaciones: un cobro, una entrada equivocada o una mensualidad. Siempre las autoriza un
 * administrador con su usuario y clave, aunque la sesión sea de un cajero.
 */
import { type FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatearPesos } from "@/core/dinero";
import { formatearFechaHora } from "@/core/fechas";
import { enEscritorio } from "@/data/plataforma/nativo";
import { type Anulable, anular, buscarAnulable, listarAnulaciones } from "@/data/repositorios/caja";
import { useSesion } from "@/modulos/acceso/sesion";
import { useRefrescarOperacion } from "@/modulos/operacion/consultas";
import { claves } from "@/modulos/parqueadero/consultas";
import {
  Aviso,
  Boton,
  Campo,
  Celda,
  Encabezado,
  Entrada,
  FilaVacia,
  Guia,
  Tabla,
  Tarjeta,
  claseEntrada,
  mensajeError,
} from "@/ui/componentes";

const claveAnulaciones = ["anulaciones"] as const;
const NOMBRE_ENTIDAD = {
  pago: "Pago",
  estadia: "Tiquete",
  suscripcion: "Mensualidad",
  gasto: "Gasto",
} as const;

export function PantallaAnulaciones() {
  const sesion = useSesion();
  const qc = useQueryClient();
  const refrescar = useRefrescarOperacion();
  const anulaciones = useQuery({
    queryKey: claveAnulaciones,
    queryFn: () => listarAnulaciones(),
    enabled: enEscritorio(),
  });
  const [texto, setTexto] = useState("");
  const [encontrado, setEncontrado] = useState<Anulable | null>(null);
  const [motivo, setMotivo] = useState("");
  const [usuario, setUsuario] = useState(sesion?.rol === "admin" ? sesion.usuario : "");
  const [clave, setClave] = useState("");
  const [hecho, setHecho] = useState<string | null>(null);

  const buscar = useMutation({
    mutationFn: () => buscarAnulable(texto),
    onSuccess: (a) => {
      setEncontrado(a);
      setHecho(null);
    },
    onError: () => setEncontrado(null),
  });

  const confirmar = useMutation({
    mutationFn: () => {
      if (!encontrado) throw new Error("Busque primero lo que va a anular");
      return anular(sesion, encontrado, motivo, { usuario, clave });
    },
    onSuccess: () => {
      setHecho(
        encontrado?.tipo === "mensualidad"
          ? `Mensualidad de ${encontrado.placa} anulada.`
          : `Tiquete ${encontrado?.tipo === "estadia" ? encontrado.consecutivo : ""} anulado.`,
      );
      setEncontrado(null);
      setTexto("");
      setMotivo("");
      setClave("");
      void qc.invalidateQueries({ queryKey: claveAnulaciones });
      void qc.invalidateQueries({ queryKey: claves.mensualidades });
      refrescar();
    },
    onError: () => setClave(""),
  });

  const puedeConfirmar = !!encontrado && motivo.trim() && usuario.trim() && clave;

  return (
    <div className="mx-auto max-w-5xl">
      <Encabezado
        titulo="Anulaciones"
        descripcion="Anule un cobro, una entrada equivocada o una mensualidad. Lo autoriza un administrador con su clave."
      />
      <Guia
        pasos={[
          "Escriba el número del recibo (R000012) o del tiquete (T000034) y presione Buscar.",
          "Revise que sea el documento correcto y escriba el motivo.",
          "Un administrador autoriza con su usuario y clave. La anulación queda registrada con su nombre.",
        ]}
      >
        Use esta pantalla cuando se cobró mal, se registró una entrada por error o hay que devolver una
        mensualidad. Lo anulado no se borra: queda en la lista de abajo para la contabilidad.
      </Guia>
      <Tarjeta titulo="Buscar">
        <form
          className="flex gap-2"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (texto.trim()) buscar.mutate();
          }}
        >
          <Entrada
            maxLength={12}
            contenedor="flex-1"
            className={`${claseEntrada} font-mono uppercase`}
            placeholder="Número de recibo (R000012) o de tiquete (T000034)"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            autoFocus
          />
          <Boton type="submit" variante="secundario" disabled={buscar.isPending}>
            Buscar
          </Boton>
        </form>
        {buscar.error && <Aviso tipo="error">{mensajeError(buscar.error)}</Aviso>}
        {hecho && <Aviso tipo="exito">{hecho}</Aviso>}

        {encontrado && (
          <form
            className="mt-4 rounded border border-red-200 bg-red-50 p-4"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (puedeConfirmar && !confirmar.isPending) confirmar.mutate();
            }}
          >
            <p className="mb-3 text-sm">
              {encontrado.tipo === "estadia" ? (
                <>
                  Tiquete <strong>{encontrado.consecutivo}</strong> de <strong>{encontrado.placa}</strong>,{" "}
                  {encontrado.estado === "abierta"
                    ? "vehículo dentro (se anula la entrada)"
                    : `salida del ${formatearFechaHora(encontrado.fecha)}`}
                  {encontrado.consecutivo_recibo &&
                    `, recibo ${encontrado.consecutivo_recibo} por ${formatearPesos(encontrado.valor ?? 0)}`}
                  .
                </>
              ) : (
                <>
                  Mensualidad de <strong>{encontrado.placa}</strong> ({encontrado.cliente}), recibo{" "}
                  {encontrado.consecutivo_recibo} por {formatearPesos(encontrado.valor)}.
                </>
              )}
            </p>
            <Campo
              etiqueta="Motivo"
              ayuda="Queda en el registro de anulaciones. Sea concreto: por ejemplo, placa mal escrita."
            >
              <Entrada
                className={claseEntrada}
                value={motivo}
                maxLength={200}
                onChange={(e) => setMotivo(e.target.value)}
                autoFocus
              />
            </Campo>
            <div className="grid grid-cols-2 gap-4">
              <Campo etiqueta="Usuario del administrador">
                <Entrada
                  maxLength={30}
                  className={claseEntrada}
                  value={usuario}
                  autoComplete="off"
                  onChange={(e) => setUsuario(e.target.value)}
                />
              </Campo>
              <Campo etiqueta="Clave del administrador">
                <Entrada
                  maxLength={64}
                  className={claseEntrada}
                  type="password"
                  value={clave}
                  autoComplete="off"
                  onChange={(e) => setClave(e.target.value)}
                />
              </Campo>
            </div>
            {confirmar.error && <Aviso tipo="error">{mensajeError(confirmar.error)}</Aviso>}
            <div className="mt-3 flex gap-2">
              <Boton type="submit" variante="peligro" disabled={!puedeConfirmar || confirmar.isPending}>
                Anular
              </Boton>
              <Boton type="button" variante="secundario" onClick={() => setEncontrado(null)}>
                Cancelar
              </Boton>
            </div>
          </form>
        )}
      </Tarjeta>

      <h2 className="mb-3 text-lg font-semibold">Anulaciones registradas</h2>
      {anulaciones.error && <Aviso tipo="error">{mensajeError(anulaciones.error)}</Aviso>}
      <Tabla columnas={["Fecha", "Qué", "Documento", "Placa", "Valor", "Motivo", "Autorizó", "Pidió"]}>
        {anulaciones.data?.map((a) => (
          <tr key={a.id}>
            <Celda>{formatearFechaHora(a.fecha)}</Celda>
            <Celda>{NOMBRE_ENTIDAD[a.entidad]}</Celda>
            <Celda>{a.documento}</Celda>
            <Celda className="font-mono">{a.placa}</Celda>
            <Celda className="whitespace-nowrap">{a.valor != null ? formatearPesos(a.valor) : "—"}</Celda>
            <Celda>{a.motivo}</Celda>
            <Celda>{a.administrador}</Celda>
            <Celda>{a.solicitante ?? "—"}</Celda>
          </tr>
        ))}
        {anulaciones.data?.length === 0 && (
          <FilaVacia>Aún no hay anulaciones. Para anular, busque arriba el recibo o el tiquete.</FilaVacia>
        )}
      </Tabla>
    </div>
  );
}
