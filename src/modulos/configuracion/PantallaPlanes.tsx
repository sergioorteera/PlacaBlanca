/** Planes de mensualidad: nombre, tipo de vehículo, días y valor. Solo el administrador. */
import { type FormEvent, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatearPesos } from "@/core/dinero";
import { type PlanForm, esquemaPlan } from "@/core/mensualidades/esquemas";
import { type Plan, guardarPlan } from "@/data/repositorios/mensualidades";
import { useSesion } from "@/modulos/acceso/sesion";
import { claves, usePlanes, useTiposVehiculo } from "@/modulos/parqueadero/consultas";
import {
  AccionesDialogo,
  Aviso,
  Boton,
  Campo,
  Casilla,
  Celda,
  Dialogo,
  Encabezado,
  Entrada,
  FilaVacia,
  Guia,
  Insignia,
  Tabla,
  claseEntrada,
  erroresDe,
  mensajeError,
} from "@/ui/componentes";
import { EntradaEntero, EntradaPesos } from "@/ui/entradas";

export function PantallaPlanes() {
  const planes = usePlanes();
  const [editando, setEditando] = useState<Plan | "nuevo" | null>(null);

  return (
    <div className="mx-auto max-w-4xl">
      <Encabezado
        titulo="Planes de mensualidad"
        descripcion="Lo que se ofrece a los clientes fijos. Cambiar un plan no altera las mensualidades ya vendidas."
      >
        <Boton onClick={() => setEditando("nuevo")}>Agregar plan</Boton>
      </Encabezado>
      <Guia>
        Un plan es lo que se le vende a un cliente fijo, por ejemplo &quot;Mes carro&quot;, 30 días por $
        180.000. Mientras la mensualidad esté vigente, el vehículo entra y sale sin pagar. Cree aquí los
        planes y véndalos en Mensualidades.
      </Guia>
      <Tabla columnas={["Plan", "Vehículo", "Días", "Valor", "Estado", ""]}>
        {planes.data?.map((p) => (
          <tr key={p.id}>
            <Celda>{p.nombre}</Celda>
            <Celda>{p.tipo_vehiculo}</Celda>
            <Celda>{p.dias}</Celda>
            <Celda>{formatearPesos(p.valor)}</Celda>
            <Celda>
              {p.activo ? <Insignia tono="verde">Activo</Insignia> : <Insignia>Inactivo</Insignia>}
            </Celda>
            <Celda className="text-right">
              <Boton variante="secundario" onClick={() => setEditando(p)}>
                Editar
              </Boton>
            </Celda>
          </tr>
        ))}
        {planes.data?.length === 0 && (
          <FilaVacia>Aún no hay planes. Agregue uno para vender mensualidades.</FilaVacia>
        )}
      </Tabla>
      {planes.error && <Aviso tipo="error">{mensajeError(planes.error)}</Aviso>}
      {editando && (
        <DialogoPlan
          key={editando === "nuevo" ? "nuevo" : editando.id}
          plan={editando === "nuevo" ? null : editando}
          onCerrar={() => setEditando(null)}
        />
      )}
    </div>
  );
}

function DialogoPlan({ plan, onCerrar }: { plan: Plan | null; onCerrar: () => void }) {
  const sesion = useSesion();
  const qc = useQueryClient();
  const tipos = useTiposVehiculo();
  const [datos, setDatos] = useState<PlanForm>({
    nombre: plan?.nombre ?? "",
    tipo_vehiculo_id: plan?.tipo_vehiculo_id ?? "",
    dias: plan?.dias ?? 30,
    valor: plan?.valor ?? 0,
    activo: plan ? plan.activo === 1 : true,
  });
  const [intentado, setIntentado] = useState(false);
  const guardar = useMutation({
    mutationFn: (d: PlanForm) => guardarPlan(sesion, plan?.id ?? null, d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: claves.planes });
      onCerrar();
    },
  });
  // Después del primer intento de guardar, los errores se actualizan mientras se corrige.
  const errores = intentado ? erroresDe(esquemaPlan.safeParse(datos)) : {};
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    setIntentado(true);
    const r = esquemaPlan.safeParse(datos);
    if (r.success) guardar.mutate(r.data);
  };

  return (
    <Dialogo titulo={plan ? `Editar ${plan.nombre}` : "Nuevo plan"} abierto onCerrar={onCerrar}>
      <form onSubmit={enviar}>
        <Campo etiqueta="Nombre" error={errores.nombre}>
          <Entrada
            maxLength={40}
            className={claseEntrada}
            value={datos.nombre}
            placeholder="Mensualidad carro"
            onChange={(e) => setDatos((d) => ({ ...d, nombre: e.target.value }))}
            autoFocus
          />
        </Campo>
        <Campo etiqueta="Tipo de vehículo" error={errores.tipo_vehiculo_id}>
          <select
            className={claseEntrada}
            value={datos.tipo_vehiculo_id}
            // Cambiar el tipo de un plan ya vendido confundiría las renovaciones.
            disabled={!!plan}
            onChange={(e) => setDatos((d) => ({ ...d, tipo_vehiculo_id: e.target.value }))}
          >
            <option value="">Elija…</option>
            {tipos.data
              ?.filter((t) => t.activo || t.id === datos.tipo_vehiculo_id)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre}
                </option>
              ))}
          </select>
        </Campo>
        <div className="grid grid-cols-2 gap-4">
          <Campo
            etiqueta="Días"
            error={errores.dias}
            ayuda="Cuántos días cubre desde que se vende. Un mes: 30."
          >
            <EntradaEntero
              max={366}
              sufijo="días"
              valor={datos.dias}
              onCambio={(n) => setDatos((d) => ({ ...d, dias: n ?? 0 }))}
            />
          </Campo>
          <Campo etiqueta="Valor" error={errores.valor}>
            <EntradaPesos valor={datos.valor} onCambio={(n) => setDatos((d) => ({ ...d, valor: n ?? 0 }))} />
          </Campo>
        </div>
        <Casilla
          etiqueta="Activo (se puede vender)"
          marcada={datos.activo}
          onCambio={(activo) => setDatos((d) => ({ ...d, activo }))}
        />
        {guardar.error && <Aviso tipo="error">{mensajeError(guardar.error)}</Aviso>}
        <AccionesDialogo>
          <Boton type="button" variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" disabled={guardar.isPending}>
            Guardar
          </Boton>
        </AccionesDialogo>
      </form>
    </Dialogo>
  );
}
