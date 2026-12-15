import { Link } from "@tanstack/react-router";
import { ahoraIso } from "@/core/fechas";
import { diasRestantes, estadoMensualidad, ultimoDia } from "@/core/mensualidades/vigencia";
import { Aviso, Tarjeta, mensajeError } from "@/ui/componentes";
import { enEscritorio } from "@/data/plataforma/nativo";
import {
  useEstadoBase,
  useMensualidades,
  useOcupacion,
  useParqueadero,
} from "@/modulos/parqueadero/consultas";

/** Aviso de mensualidades que vencen pronto, para llamar al cliente a tiempo. */
function AvisoMensualidades() {
  const mensualidades = useMensualidades();
  const ahora = ahoraIso();
  const porVencer = (mensualidades.data ?? []).filter(
    (m) => estadoMensualidad({ ...m, inicio: m.cubierta_desde ?? m.inicio }, ahora) === "por_vencer",
  );
  if (porVencer.length === 0) return null;
  return (
    <Tarjeta titulo={`Mensualidades por vencer (${porVencer.length})`}>
      <ul className="divide-y divide-slate-100 text-sm">
        {porVencer.slice(0, 8).map((m) => {
          const dias = diasRestantes(m.fin, ahora);
          return (
            <li key={m.id} className="flex justify-between py-1.5">
              <span>
                <span className="font-mono font-semibold">{m.placa}</span> · {m.cliente}
                {m.telefono && <span className="text-slate-500"> · {m.telefono}</span>}
              </span>
              <span className="text-amber-800">
                hasta el {ultimoDia(m.fin)} ({dias} {dias === 1 ? "día" : "días"})
              </span>
            </li>
          );
        })}
      </ul>
      <Link to="/mensualidades" className="mt-3 inline-block text-sm text-marca underline">
        Ver mensualidades
      </Link>
    </Tarjeta>
  );
}

export function PantallaInicio() {
  const activo = enEscritorio();
  const estado = useEstadoBase();
  const parqueadero = useParqueadero();
  const ocupacion = useOcupacion();

  return (
    <div className="max-w-3xl">
      <h1 className="mb-6 text-2xl font-bold">{parqueadero.data?.nombre ?? "PlacaBlanca"}</h1>

      {activo && <AvisoMensualidades />}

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
                <td>{o.cupos > 0 ? o.cupos : "Sin límite"}</td>
                <td>{o.ocupados}</td>
                <td>{o.cupos > 0 ? Math.max(0, o.disponibles) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-slate-500">
          Los cupos se configuran en Configuración, Vehículos y cupos.
        </p>
      </Tarjeta>
    </div>
  );
}
