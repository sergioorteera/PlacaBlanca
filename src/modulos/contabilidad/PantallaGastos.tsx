/** Gastos del parqueadero: registrar, consultar por periodo, anular y administrar categorías. */
import { type FormEvent, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { esquemaGasto } from "@/core/contabilidad/esquemas";
import { type Rango, describirRango, rangoRapido } from "@/core/contabilidad/periodos";
import { formatearPesos } from "@/core/dinero";
import { ahoraIso, formatearFechaHora } from "@/core/fechas";
import { type FilaGasto, anularGasto, guardarCategoria, registrarGasto } from "@/data/repositorios/gastos";
import { useSesion } from "@/modulos/acceso/sesion";
import { useMediosPago } from "@/modulos/parqueadero/consultas";
import {
  AccionesDialogo,
  Aviso,
  Boton,
  Campo,
  Celda,
  Dialogo,
  Encabezado,
  Entrada,
  EntradaFecha,
  FilaVacia,
  Guia,
  Insignia,
  Tabla,
  Tarjeta,
  claseEntrada,
  erroresDe,
  mensajeError,
  numeroDe,
} from "@/ui/componentes";
import { EntradaPesos } from "@/ui/entradas";
import { clavesContabilidad, useCategorias, useGastos } from "./consultas";
import { SelectorRango } from "./SelectorRango";

function useRefrescarContabilidad() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: clavesContabilidad.gastos });
    void qc.invalidateQueries({ queryKey: clavesContabilidad.reporte });
    void qc.invalidateQueries({ queryKey: clavesContabilidad.categorias });
  };
}

export function PantallaGastos() {
  const [rango, setRango] = useState<Rango>(() => rangoRapido("mes"));
  const gastos = useGastos(rango);
  const [anulando, setAnulando] = useState<FilaGasto | null>(null);
  const validos = (gastos.data ?? []).filter((g) => g.estado === "valido");
  const total = validos.reduce((s, g) => s + g.valor, 0);

  return (
    <div className="mx-auto max-w-6xl">
      <Encabezado
        titulo="Gastos"
        descripcion="Lo que se paga para operar el parqueadero. Los gastos pagados con el efectivo del cajón los registra el cajero en Turno y cierre."
      />
      <Guia>
        Registre aquí lo que paga el negocio fuera de la caja del turno: arriendo, nómina, servicios,
        mantenimiento. Así los reportes muestran la utilidad real. Si el gasto salió del efectivo del cajón
        durante un turno, el cajero lo registra en Turno y cierre para que el arqueo cuadre.
      </Guia>
      <FormularioGasto />
      <h2 className="mb-3 text-lg font-semibold">
        Gastos del {describirRango(rango)}: {formatearPesos(total)}
      </h2>
      <SelectorRango rango={rango} onCambio={setRango} />
      {gastos.error && <Aviso tipo="error">{mensajeError(gastos.error)}</Aviso>}
      <Tabla columnas={["Fecha", "Descripción", "Categoría", "Pagado con", "Registró", "Valor", ""]}>
        {(gastos.data ?? []).map((g) => {
          const anulado = g.estado === "anulado";
          return (
            <tr key={g.id} className={anulado ? "text-slate-400" : ""}>
              <Celda className="whitespace-nowrap">{formatearFechaHora(g.fecha)}</Celda>
              <Celda>
                <span className={anulado ? "line-through" : ""}>{g.descripcion}</span>
                {g.soporte && <span className="text-slate-500"> · {g.soporte}</span>}
              </Celda>
              <Celda>{g.categoria}</Celda>
              <Celda>
                {g.medio_pago}
                {g.turno_id && <span className="text-slate-500"> (cajón)</span>}
              </Celda>
              <Celda>{g.usuario}</Celda>
              <Celda className="text-right whitespace-nowrap">{formatearPesos(g.valor)}</Celda>
              <Celda className="text-right">
                {anulado ? (
                  <Insignia tono="rojo">Anulado</Insignia>
                ) : g.turno_estado === "cerrado" ? (
                  <span className="text-xs text-slate-400" title="El turno de este gasto ya se cerró">
                    Turno cerrado
                  </span>
                ) : (
                  <Boton type="button" variante="secundario" onClick={() => setAnulando(g)}>
                    Anular
                  </Boton>
                )}
              </Celda>
            </tr>
          );
        })}
        {gastos.data?.length === 0 && (
          <FilaVacia>No hay gastos en este periodo. Regístrelos con el formulario de arriba.</FilaVacia>
        )}
      </Tabla>
      <div className="mt-6">
        <Categorias />
      </div>
      {anulando && <DialogoAnularGasto gasto={anulando} onCerrar={() => setAnulando(null)} />}
    </div>
  );
}

function FormularioGasto() {
  const sesion = useSesion();
  const refrescar = useRefrescarContabilidad();
  const categorias = useCategorias();
  const medios = useMediosPago();
  const hoy = ahoraIso().slice(0, 10);
  const [fecha, setFecha] = useState(hoy);
  const [descripcion, setDescripcion] = useState("");
  const [valorTexto, setValorTexto] = useState("");
  const [categoriaId, setCategoriaId] = useState("");
  const [medioId, setMedioId] = useState("");
  const [soporte, setSoporte] = useState("");
  const [intentado, setIntentado] = useState(false);
  const [hecho, setHecho] = useState<string | null>(null);

  const activas = (categorias.data ?? []).filter((c) => c.activo);
  const mediosActivos = (medios.data ?? []).filter((m) => m.activo);

  const registrar = useMutation({
    mutationFn: (g: Parameters<typeof registrarGasto>[1]) => registrarGasto(sesion, g, { fecha }),
    onSuccess: () => {
      setHecho(`Gasto "${descripcion.trim()}" registrado.`);
      setDescripcion("");
      setValorTexto("");
      setSoporte("");
      setIntentado(false);
      refrescar();
    },
  });

  const datos = {
    descripcion,
    valor: numeroDe(valorTexto) ?? Number.NaN,
    categoria_id: categoriaId,
    medio_pago_id: medioId,
    soporte,
  };
  // Después del primer intento de guardar, los errores se actualizan mientras se corrige.
  const errores = intentado ? erroresDe(esquemaGasto.safeParse(datos)) : {};

  function enviar(e: FormEvent) {
    e.preventDefault();
    setHecho(null);
    setIntentado(true);
    if (esquemaGasto.safeParse(datos).success) registrar.mutate(datos);
  }

  return (
    <Tarjeta titulo="Registrar gasto">
      <form onSubmit={enviar} noValidate>
        <div className="grid gap-x-4 md:grid-cols-3">
          <Campo etiqueta="Fecha en que se pagó">
            <EntradaFecha valor={fecha} max={hoy} onCambio={setFecha} />
          </Campo>
          <div className="md:col-span-2">
            <Campo etiqueta="Descripción" error={errores.descripcion}>
              <Entrada
                className={claseEntrada}
                value={descripcion}
                maxLength={120}
                placeholder="Ej. Recibo de energía de noviembre"
                onChange={(e) => setDescripcion(e.target.value)}
              />
            </Campo>
          </div>
          <Campo etiqueta="Categoría" error={errores.categoria_id}>
            <select
              className={claseEntrada}
              value={categoriaId}
              onChange={(e) => setCategoriaId(e.target.value)}
            >
              <option value="">Elija…</option>
              {activas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Valor" error={errores.valor}>
            <EntradaPesos
              max={100_000_000}
              valor={numeroDe(valorTexto)}
              onCambio={(n) => setValorTexto(n == null ? "" : String(n))}
            />
          </Campo>
          <Campo
            etiqueta="Pagado con"
            error={errores.medio_pago_id}
            ayuda="Solo para el reporte. No descuenta del cajón de ningún turno."
          >
            <select className={claseEntrada} value={medioId} onChange={(e) => setMedioId(e.target.value)}>
              <option value="">Elija…</option>
              {mediosActivos.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nombre}
                </option>
              ))}
            </select>
          </Campo>
          <Campo
            etiqueta="Soporte (opcional)"
            error={errores.soporte}
            ayuda="El número de la factura o recibo, para encontrarlo si el contador lo pide."
          >
            <Entrada
              className={claseEntrada}
              value={soporte}
              maxLength={60}
              placeholder="Número de factura o recibo"
              onChange={(e) => setSoporte(e.target.value)}
            />
          </Campo>
        </div>
        <Boton type="submit" disabled={registrar.isPending}>
          Registrar gasto
        </Boton>
      </form>
      {hecho && <Aviso tipo="exito">{hecho}</Aviso>}
      {registrar.error && <Aviso tipo="error">{mensajeError(registrar.error)}</Aviso>}
    </Tarjeta>
  );
}

function DialogoAnularGasto({ gasto, onCerrar }: { gasto: FilaGasto; onCerrar: () => void }) {
  const sesion = useSesion();
  const refrescar = useRefrescarContabilidad();
  const [motivo, setMotivo] = useState("");
  const anular = useMutation({
    mutationFn: () => anularGasto(sesion, gasto.id, motivo),
    onSuccess: () => {
      refrescar();
      onCerrar();
    },
  });
  return (
    <Dialogo titulo="Anular gasto" abierto onCerrar={onCerrar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (motivo.trim() && !anular.isPending) anular.mutate();
        }}
      >
        <p className="mb-4 text-sm">
          {gasto.descripcion} por <strong>{formatearPesos(gasto.valor)}</strong>, del{" "}
          {formatearFechaHora(gasto.fecha)}. Queda registrado como anulado; no se borra.
        </p>
        <Campo etiqueta="Motivo">
          <Entrada
            className={claseEntrada}
            value={motivo}
            maxLength={120}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </Campo>
        {anular.error && <Aviso tipo="error">{mensajeError(anular.error)}</Aviso>}
        <AccionesDialogo>
          <Boton type="button" variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" variante="peligro" disabled={!motivo.trim() || anular.isPending}>
            Anular
          </Boton>
        </AccionesDialogo>
      </form>
    </Dialogo>
  );
}

function Categorias() {
  const sesion = useSesion();
  const refrescar = useRefrescarContabilidad();
  const categorias = useCategorias();
  const [nombre, setNombre] = useState("");
  const guardar = useMutation({
    mutationFn: (c: { id: string | null; nombre: string; activo: boolean }) =>
      guardarCategoria(sesion, c.id, { nombre: c.nombre, activo: c.activo }),
    onSuccess: (_, c) => {
      if (!c.id) setNombre("");
      refrescar();
    },
  });
  return (
    <Tarjeta titulo="Categorías de gasto">
      <form
        className="mb-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (nombre.trim()) guardar.mutate({ id: null, nombre, activo: true });
        }}
      >
        <Entrada
          contenedor="w-full max-w-xs"
          placeholder="Nueva categoría"
          value={nombre}
          maxLength={40}
          onChange={(e) => setNombre(e.target.value)}
        />
        <Boton type="submit" variante="secundario" disabled={!nombre.trim() || guardar.isPending}>
          Agregar
        </Boton>
      </form>
      {guardar.error && <Aviso tipo="error">{mensajeError(guardar.error)}</Aviso>}
      <ul className="flex flex-wrap gap-2">
        {(categorias.data ?? []).map((c) => (
          <li
            key={c.id}
            className={`flex items-center gap-2 rounded-full border px-3 py-1 text-sm ${
              c.activo ? "border-slate-300" : "border-dashed border-slate-300 text-slate-400"
            }`}
          >
            {c.nombre}
            <button
              type="button"
              className="text-xs text-marca hover:underline"
              disabled={guardar.isPending}
              onClick={() => guardar.mutate({ id: c.id, nombre: c.nombre, activo: !c.activo })}
            >
              {c.activo ? "Desactivar" : "Activar"}
            </button>
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}
