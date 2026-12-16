/** Tipos de vehículo con sus cupos y medios de pago: listas cortas con alta y edición. */
import { type FormEvent, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  type MedioPagoForm,
  type TipoVehiculoForm,
  esquemaMedioPago,
  esquemaTipoVehiculo,
} from "@/core/configuracion/esquemas";
import {
  type MedioPago,
  type TipoVehiculo,
  guardarMedioPago,
  guardarTipoVehiculo,
} from "@/data/repositorios/catalogos";
import { useSesion } from "@/modulos/acceso/sesion";
import { claves, useMediosPago, useTiposVehiculo } from "@/modulos/parqueadero/consultas";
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
  Guia,
  Insignia,
  Tabla,
  claseEntrada,
  erroresDe,
  mensajeError,
} from "@/ui/componentes";
import { EntradaEntero } from "@/ui/entradas";

// ---------- Tipos de vehículo ----------

export function PantallaTiposVehiculo() {
  const tipos = useTiposVehiculo();
  const [editando, setEditando] = useState<TipoVehiculo | "nuevo" | null>(null);
  const total = tipos.data?.filter((t) => t.activo).reduce((s, t) => s + t.cupos, 0) ?? 0;

  return (
    <div className="mx-auto max-w-3xl">
      <Encabezado
        titulo="Tipos de vehículo y cupos"
        descripcion={`Los vehículos que recibe el parqueadero y cuántos caben de cada uno. Capacidad total: ${total} cupos.`}
      >
        <Boton onClick={() => setEditando("nuevo")}>Agregar tipo</Boton>
      </Encabezado>
      <Guia>
        Los tipos de vehículo son los botones que el cajero elige al registrar una entrada. Los cupos son
        cuántos caben de cada tipo: con 0 no hay límite. Un tipo que ya no recibe desactívelo; no se borra
        porque tiene historial.
      </Guia>
      <Tabla columnas={["Tipo", "Cupos", "Estado", ""]}>
        {tipos.data?.map((t) => (
          <tr key={t.id}>
            <Celda>{t.nombre}</Celda>
            <Celda>{t.cupos}</Celda>
            <Celda>
              {t.activo ? <Insignia tono="verde">Activo</Insignia> : <Insignia>Inactivo</Insignia>}
            </Celda>
            <Celda className="text-right">
              <Boton variante="secundario" onClick={() => setEditando(t)}>
                Editar
              </Boton>
            </Celda>
          </tr>
        ))}
      </Tabla>
      {tipos.error && <Aviso tipo="error">{mensajeError(tipos.error)}</Aviso>}
      {editando && (
        <DialogoTipo
          key={editando === "nuevo" ? "nuevo" : editando.id}
          tipo={editando === "nuevo" ? null : editando}
          onCerrar={() => setEditando(null)}
        />
      )}
    </div>
  );
}

function DialogoTipo({ tipo, onCerrar }: { tipo: TipoVehiculo | null; onCerrar: () => void }) {
  const sesion = useSesion();
  const qc = useQueryClient();
  const [datos, setDatos] = useState<TipoVehiculoForm>({
    nombre: tipo?.nombre ?? "",
    cupos: tipo?.cupos ?? 0,
    activo: tipo ? tipo.activo === 1 : true,
  });
  const [intentado, setIntentado] = useState(false);
  const guardar = useMutation({
    mutationFn: (d: TipoVehiculoForm) => guardarTipoVehiculo(sesion, tipo?.id ?? null, d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: claves.tipos });
      qc.invalidateQueries({ queryKey: claves.ocupacion });
      onCerrar();
    },
  });
  // Después del primer intento de guardar, los errores se actualizan mientras se corrige.
  const errores = intentado ? erroresDe(esquemaTipoVehiculo.safeParse(datos)) : {};
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    setIntentado(true);
    const r = esquemaTipoVehiculo.safeParse(datos);
    if (r.success) guardar.mutate(r.data);
  };

  return (
    <Dialogo titulo={tipo ? `Editar ${tipo.nombre}` : "Nuevo tipo de vehículo"} abierto onCerrar={onCerrar}>
      <form onSubmit={enviar}>
        <Campo etiqueta="Nombre" error={errores.nombre}>
          <Entrada
            maxLength={30}
            className={claseEntrada}
            value={datos.nombre}
            onChange={(e) => setDatos((d) => ({ ...d, nombre: e.target.value }))}
            autoFocus
          />
        </Campo>
        <Campo
          etiqueta="Cupos"
          error={errores.cupos}
          ayuda="Cuántos vehículos de este tipo caben. Con 0 no hay límite y no se muestran cupos libres."
        >
          <EntradaEntero
            max={10_000}
            valor={datos.cupos}
            onCambio={(n) => setDatos((d) => ({ ...d, cupos: n ?? 0 }))}
          />
        </Campo>
        <Casilla
          etiqueta="Activo (aparece al registrar entradas)"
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

// ---------- Medios de pago ----------

export function PantallaMediosPago() {
  const medios = useMediosPago();
  const [editando, setEditando] = useState<MedioPago | "nuevo" | null>(null);

  return (
    <div className="mx-auto max-w-3xl">
      <Encabezado
        titulo="Medios de pago"
        descripcion="Los marcados como efectivo se suman al dinero que debe haber en la caja"
      >
        <Boton onClick={() => setEditando("nuevo")}>Agregar medio</Boton>
      </Encabezado>
      <Guia>
        Son las formas en que le pagan: efectivo, Nequi, Daviplata, tarjeta. Al cerrar el turno se muestra lo
        recibido por cada una. Solo lo que entra al cajón debe marcarse como efectivo, porque eso es lo que se
        cuenta en el arqueo.
      </Guia>
      <Tabla columnas={["Medio", "Tipo", "Estado", ""]}>
        {medios.data?.map((m) => (
          <tr key={m.id}>
            <Celda>{m.nombre}</Celda>
            <Celda>{m.es_efectivo ? <Insignia tono="azul">Efectivo</Insignia> : "Electrónico"}</Celda>
            <Celda>
              {m.activo ? <Insignia tono="verde">Activo</Insignia> : <Insignia>Inactivo</Insignia>}
            </Celda>
            <Celda className="text-right">
              <Boton variante="secundario" onClick={() => setEditando(m)}>
                Editar
              </Boton>
            </Celda>
          </tr>
        ))}
      </Tabla>
      {medios.error && <Aviso tipo="error">{mensajeError(medios.error)}</Aviso>}
      {editando && (
        <DialogoMedio
          key={editando === "nuevo" ? "nuevo" : editando.id}
          medio={editando === "nuevo" ? null : editando}
          onCerrar={() => setEditando(null)}
        />
      )}
    </div>
  );
}

function DialogoMedio({ medio, onCerrar }: { medio: MedioPago | null; onCerrar: () => void }) {
  const sesion = useSesion();
  const qc = useQueryClient();
  const [datos, setDatos] = useState<MedioPagoForm>({
    nombre: medio?.nombre ?? "",
    es_efectivo: medio ? medio.es_efectivo === 1 : false,
    activo: medio ? medio.activo === 1 : true,
  });
  const [intentado, setIntentado] = useState(false);
  const guardar = useMutation({
    mutationFn: (d: MedioPagoForm) => guardarMedioPago(sesion, medio?.id ?? null, d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: claves.medios });
      onCerrar();
    },
  });
  // Después del primer intento de guardar, los errores se actualizan mientras se corrige.
  const errores = intentado ? erroresDe(esquemaMedioPago.safeParse(datos)) : {};
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    setIntentado(true);
    const r = esquemaMedioPago.safeParse(datos);
    if (r.success) guardar.mutate(r.data);
  };

  return (
    <Dialogo titulo={medio ? `Editar ${medio.nombre}` : "Nuevo medio de pago"} abierto onCerrar={onCerrar}>
      <form onSubmit={enviar}>
        <Campo etiqueta="Nombre" error={errores.nombre}>
          <Entrada
            maxLength={30}
            className={claseEntrada}
            value={datos.nombre}
            onChange={(e) => setDatos((d) => ({ ...d, nombre: e.target.value }))}
            autoFocus
          />
        </Campo>
        <Casilla
          etiqueta="Es efectivo (entra al cajón)"
          marcada={datos.es_efectivo}
          onCambio={(es_efectivo) => setDatos((d) => ({ ...d, es_efectivo }))}
        />
        <Casilla
          etiqueta="Activo"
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
