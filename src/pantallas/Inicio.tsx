import { useQuery } from "@tanstack/react-query";
import { Aviso, Tarjeta, mensajeError } from "../componentes/ui";
import { enEscritorio, nativo } from "../data/nativo";
import { obtenerOcupacion, obtenerParqueadero } from "../data/parqueadero";

export function Inicio() {
  const activo = enEscritorio();
  const estado = useQuery({ queryKey: ["estado-base"], queryFn: nativo.estadoBase, enabled: activo });
  const parqueadero = useQuery({ queryKey: ["parqueadero"], queryFn: obtenerParqueadero, enabled: activo });
  const ocupacion = useQuery({ queryKey: ["ocupacion"], queryFn: obtenerOcupacion, enabled: activo });

  return (
    <div className="max-w-3xl">
      <h1 className="mb-6 text-2xl font-bold">{parqueadero.data?.nombre ?? "PlacaBlanca"}</h1>

      <Tarjeta titulo="Estado del sistema">
        {estado.error && <Aviso tipo="error">{mensajeError(estado.error)}</Aviso>}
        {estado.data && (
          <dl className="grid grid-cols-[12rem_1fr] gap-y-2 text-sm">
            <dt className="text-slate-500">Archivo de la base</dt>
            <dd className="font-mono break-all">{estado.data.ruta}</dd>
            <dt className="text-slate-500">Versión de SQLite</dt>
            <dd>{estado.data.version_sqlite}</dd>
            <dt className="text-slate-500">Migraciones aplicadas</dt>
            <dd>{estado.data.migraciones.join(", ")}</dd>
          </dl>
        )}
        {!activo && <p className="text-sm text-slate-500">Sin conexión a la base.</p>}
      </Tarjeta>

      <Tarjeta titulo="Ocupación">
        {ocupacion.error && <Aviso tipo="error">{mensajeError(ocupacion.error)}</Aviso>}
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-slate-500">
              <th className="pb-2">Tipo de vehículo</th>
              <th className="pb-2">Cupos</th>
              <th className="pb-2">Ocupados</th>
              <th className="pb-2">Disponibles</th>
            </tr>
          </thead>
          <tbody>
            {ocupacion.data?.map((o) => (
              <tr key={o.tipo_vehiculo_id} className="border-t border-slate-100">
                <td className="py-2">{o.nombre}</td>
                <td>{o.cupos}</td>
                <td>{o.ocupados}</td>
                <td>{o.disponibles}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-slate-500">
          Los cupos se configuran en el módulo de configuración. Las entradas y salidas llegan en el módulo 3.
        </p>
      </Tarjeta>
    </div>
  );
}
