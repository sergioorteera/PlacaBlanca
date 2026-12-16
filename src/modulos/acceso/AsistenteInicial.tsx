/**
 * Asistente de primer uso: aparece al administrador hasta que lo termina u omite. Tres pasos:
 * datos del parqueadero, vehículos con cupos y tarifa, y qué sigue.
 */
import { type FormEvent, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  type DatosAsistente,
  SUGERIDOS,
  esquemaAsistente,
  esquemaDatosAsistente,
} from "@/core/configuracion/asistente";
import { formatearPesos } from "@/core/dinero";
import { completarAsistente, omitirAsistente } from "@/data/repositorios/parqueadero";
import { claves, useParqueadero, useTiposVehiculo } from "@/modulos/parqueadero/consultas";
import {
  Aviso,
  Boton,
  Campo,
  Casilla,
  claseEntrada,
  erroresPorCampo,
  mensajeError,
  numeroDe,
} from "@/ui/componentes";
import { useSesion } from "./sesion";

type Vehiculo = DatosAsistente["vehiculos"][number];

const PASOS = ["Su parqueadero", "Vehículos y tarifas", "Listo"] as const;

export function AsistenteInicial() {
  const sesion = useSesion();
  const qc = useQueryClient();
  const parqueadero = useParqueadero();
  const tipos = useTiposVehiculo();
  const [paso, setPaso] = useState(0);
  const [datos, setDatos] = useState<Omit<DatosAsistente, "vehiculos"> | null>(null);
  const [vehiculos, setVehiculos] = useState<Vehiculo[] | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});

  const terminar = () => {
    void qc.invalidateQueries({ queryKey: claves.parqueadero });
    void qc.invalidateQueries({ queryKey: claves.tipos });
    void qc.invalidateQueries({ queryKey: ["tarifas"] });
    void qc.invalidateQueries({ queryKey: claves.ocupacion });
  };
  const guardar = useMutation({
    mutationFn: (d: DatosAsistente) => completarAsistente(sesion, d),
    onSuccess: () => setPaso(2),
  });
  const omitir = useMutation({ mutationFn: () => omitirAsistente(sesion), onSuccess: terminar });

  // Valores iniciales cuando llegan los datos.
  if (!datos && parqueadero.data) {
    const p = parqueadero.data;
    setDatos({
      nombre: p.nombre === "Mi parqueadero" ? "" : p.nombre,
      nit: p.nit,
      direccion: p.direccion,
      telefono: p.telefono,
    });
  }
  if (!vehiculos && tipos.data) {
    setVehiculos(
      tipos.data.map((t) => ({
        tipo_vehiculo_id: t.id,
        nombre: t.nombre,
        recibe: t.activo === 1 && t.nombre !== "Bicicleta",
        cupos: t.cupos,
        ...(SUGERIDOS[t.nombre] ?? { valor_hora: 0, minutos_fraccion: 15, valor_fraccion: 0 }),
      })),
    );
  }
  if (!datos || !vehiculos) return null;

  const pasoParqueadero = (e: FormEvent) => {
    e.preventDefault();
    const r = esquemaDatosAsistente.safeParse(datos);
    const err = r.success ? {} : erroresPorCampo(r.error.issues);
    setErrores(err);
    if (Object.keys(err).length === 0) setPaso(1);
  };

  const pasoVehiculos = (e: FormEvent) => {
    e.preventDefault();
    const completo = { ...datos, vehiculos };
    const r = esquemaAsistente.safeParse(completo);
    if (!r.success) {
      const err: Record<string, string> = {};
      for (const i of r.error.issues) {
        const clave = i.path.length > 1 ? `${String(i.path[1])}.${String(i.path[2])}` : String(i.path[0]);
        err[clave] ??= i.message;
      }
      setErrores(err);
      return;
    }
    setErrores({});
    guardar.mutate(r.data);
  };

  const cambiarVehiculo = (i: number, cambio: Partial<Vehiculo>) =>
    setVehiculos((vs) => vs!.map((v, j) => (j === i ? { ...v, ...cambio } : v)));

  return (
    <div className="flex h-full items-start justify-center overflow-auto bg-slate-800 p-6">
      <div className="w-full max-w-3xl rounded-lg bg-white p-8 shadow-xl">
        <div className="mb-1 text-2xl font-bold text-marca">Bienvenido a PlacaBlanca</div>
        <p className="mb-6 text-sm text-slate-500">
          Tres pasos para empezar a recibir vehículos. Todo se puede cambiar después en Configuración.
        </p>
        <ol className="mb-6 flex gap-2 text-sm">
          {PASOS.map((n, i) => (
            <li
              key={n}
              className={`flex-1 rounded border px-3 py-2 ${
                i === paso
                  ? "border-marca bg-blue-50 font-medium text-marca"
                  : i < paso
                    ? "border-green-300 bg-green-50 text-green-800"
                    : "border-slate-200 text-slate-500"
              }`}
            >
              {i + 1}. {n}
            </li>
          ))}
        </ol>

        {paso === 0 && (
          <form onSubmit={pasoParqueadero} noValidate>
            <p className="mb-4 text-sm text-slate-600">Así aparece en los tiquetes y recibos.</p>
            <Campo etiqueta="Nombre del parqueadero" error={errores.nombre}>
              <input
                className={claseEntrada}
                value={datos.nombre}
                maxLength={60}
                autoFocus
                onChange={(e) => setDatos({ ...datos, nombre: e.target.value })}
              />
            </Campo>
            <div className="grid gap-x-4 md:grid-cols-2">
              <Campo etiqueta="NIT o cédula (opcional)" error={errores.nit}>
                <input
                  className={claseEntrada}
                  value={datos.nit}
                  maxLength={20}
                  onChange={(e) => setDatos({ ...datos, nit: e.target.value })}
                />
              </Campo>
              <Campo etiqueta="Teléfono (opcional)" error={errores.telefono}>
                <input
                  className={claseEntrada}
                  value={datos.telefono}
                  maxLength={40}
                  onChange={(e) => setDatos({ ...datos, telefono: e.target.value })}
                />
              </Campo>
            </div>
            <Campo etiqueta="Dirección (opcional)" error={errores.direccion}>
              <input
                className={claseEntrada}
                value={datos.direccion}
                maxLength={120}
                onChange={(e) => setDatos({ ...datos, direccion: e.target.value })}
              />
            </Campo>
            <div className="mt-4 flex justify-between">
              <Boton
                type="button"
                variante="secundario"
                onClick={() => omitir.mutate()}
                disabled={omitir.isPending}
              >
                Configurar después
              </Boton>
              <Boton type="submit">Siguiente</Boton>
            </div>
            {omitir.error && <Aviso tipo="error">{mensajeError(omitir.error)}</Aviso>}
          </form>
        )}

        {paso === 1 && (
          <form onSubmit={pasoVehiculos} noValidate>
            <p className="mb-4 text-sm text-slate-600">
              Marque los vehículos que recibe. La tarifa es por hora y fracción: la primera hora completa y
              después cada fracción. Cupos en 0 significa sin límite.
            </p>
            {errores.vehiculos && <Aviso tipo="error">{errores.vehiculos}</Aviso>}
            <div className="mt-3 space-y-3">
              {vehiculos.map((v, i) => (
                <div key={v.tipo_vehiculo_id} className="rounded border border-slate-200 p-4">
                  <Casilla
                    etiqueta={`Recibimos ${v.nombre.toLowerCase()}s`}
                    marcada={v.recibe}
                    onCambio={(recibe) => cambiarVehiculo(i, { recibe })}
                  />
                  {v.recibe && (
                    <>
                      <div className="grid gap-x-3 md:grid-cols-4">
                        <Campo etiqueta="Cupos" error={errores[`${i}.cupos`]}>
                          <input
                            type="number"
                            min={0}
                            step={1}
                            className={claseEntrada}
                            value={v.cupos}
                            onChange={(e) => cambiarVehiculo(i, { cupos: numeroDe(e.target.value) ?? 0 })}
                          />
                        </Campo>
                        <Campo etiqueta="Primera hora" error={errores[`${i}.valor_hora`]}>
                          <input
                            type="number"
                            min={0}
                            step={1}
                            className={claseEntrada}
                            value={v.valor_hora}
                            onChange={(e) =>
                              cambiarVehiculo(i, { valor_hora: numeroDe(e.target.value) ?? 0 })
                            }
                          />
                        </Campo>
                        <Campo etiqueta="Fracción de (min)" error={errores[`${i}.minutos_fraccion`]}>
                          <input
                            type="number"
                            min={1}
                            max={60}
                            step={1}
                            className={claseEntrada}
                            value={v.minutos_fraccion}
                            onChange={(e) =>
                              cambiarVehiculo(i, { minutos_fraccion: numeroDe(e.target.value) ?? 0 })
                            }
                          />
                        </Campo>
                        <Campo etiqueta="Valor fracción" error={errores[`${i}.valor_fraccion`]}>
                          <input
                            type="number"
                            min={0}
                            step={1}
                            className={claseEntrada}
                            value={v.valor_fraccion}
                            onChange={(e) =>
                              cambiarVehiculo(i, { valor_fraccion: numeroDe(e.target.value) ?? 0 })
                            }
                          />
                        </Campo>
                      </div>
                      {v.valor_hora > 0 && v.valor_fraccion > 0 && v.minutos_fraccion > 0 && (
                        <p className="text-xs text-slate-500">
                          Ejemplo: 1 hora y 20 minutos ={" "}
                          {formatearPesos(
                            v.valor_hora + Math.ceil(20 / v.minutos_fraccion) * v.valor_fraccion,
                          )}
                          .
                        </p>
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-6 flex justify-between">
              <Boton type="button" variante="secundario" onClick={() => setPaso(0)}>
                Atrás
              </Boton>
              <Boton type="submit" disabled={guardar.isPending}>
                {guardar.isPending ? "Guardando…" : "Guardar y continuar"}
              </Boton>
            </div>
            {guardar.error && <Aviso tipo="error">{mensajeError(guardar.error)}</Aviso>}
          </form>
        )}

        {paso === 2 && (
          <div>
            <p className="mb-3 text-sm">Listo. {datos.nombre} ya puede recibir vehículos. Lo que sigue:</p>
            <ul className="mb-6 list-disc space-y-1 pl-5 text-sm text-slate-700">
              <li>
                <strong>Impresora</strong>: conéctela y configúrela en Configuración, Impresora. Sin
                impresora, los tiquetes se ven en pantalla.
              </li>
              <li>
                <strong>Cajeros</strong>: cree un usuario para cada uno en Administración, Usuarios.
              </li>
              <li>
                <strong>Copias de seguridad</strong>: se hacen solas cada día. Elija una memoria USB o una
                carpeta de la nube en Configuración, Copias de seguridad.
              </li>
              <li>
                <strong>Mensualidades y medios de pago</strong>: créelos en Configuración cuando los necesite.
              </li>
            </ul>
            <div className="flex justify-end">
              <Boton type="button" onClick={terminar}>
                Empezar
              </Boton>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
