/** Tipos de vehículo con sus cupos y medios de pago: listas cortas con alta y edición. */
import { type FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
  listarMediosPago,
  listarTiposVehiculo,
} from "@/data/repositorios/catalogos";
import { useSesion } from "@/modulos/acceso/sesion";
import { claves } from "@/modulos/parqueadero/consultas";
import {
  AccionesDialogo,
  Aviso,
  Boton,
  Campo,
  Casilla,
  Celda,
  Dialogo,
  Encabezado,
  Insignia,
  Tabla,
  claseEntrada,
  erroresPorCampo,
  mensajeError,
  numeroDe,
} from "@/ui/componentes";

export const clavesCatalogos = {
  tipos: ["tipos-vehiculo"] as const,
  medios: ["medios-pago"] as const,
};

export const useTiposVehiculo = () =>
  useQuery({ queryKey: clavesCatalogos.tipos, queryFn: listarTiposVehiculo });

// ---------- Tipos de vehículo ----------

export function PantallaTiposVehiculo() {
  const tipos = useTiposVehiculo();
  const [editando, setEditando] = useState<TipoVehiculo | "nuevo" | null>(null);
  const total = tipos.data?.filter((t) => t.activo).reduce((s, t) => s + t.cupos, 0) ?? 0;

  return (
    <div className="max-w-3xl">
      <Encabezado titulo="Tipos de vehículo y cupos" descripcion={`Capacidad total: ${total} cupos`}>
        <Boton onClick={() => setEditando("nuevo")}>Agregar tipo</Boton>
      </Encabezado>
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
  const [errores, setErrores] = useState<Record<string, string>>({});
  const guardar = useMutation({
    mutationFn: (d: TipoVehiculoForm) => guardarTipoVehiculo(sesion, tipo?.id ?? null, d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: clavesCatalogos.tipos });
      qc.invalidateQueries({ queryKey: claves.ocupacion });
      onCerrar();
    },
  });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const r = esquemaTipoVehiculo.safeParse(datos);
    setErrores(r.success ? {} : erroresPorCampo(r.error.issues));
    if (r.success) guardar.mutate(r.data);
  };

  return (
    <Dialogo titulo={tipo ? `Editar ${tipo.nombre}` : "Nuevo tipo de vehículo"} abierto onCerrar={onCerrar}>
      <form onSubmit={enviar}>
        <Campo etiqueta="Nombre" error={errores.nombre}>
          <input
            className={claseEntrada}
            value={datos.nombre}
            onChange={(e) => setDatos((d) => ({ ...d, nombre: e.target.value }))}
            autoFocus
          />
        </Campo>
        <Campo etiqueta="Cupos" error={errores.cupos}>
          <input
            type="number"
            min={0}
            className={claseEntrada}
            value={datos.cupos}
            onChange={(e) => setDatos((d) => ({ ...d, cupos: numeroDe(e.target.value) ?? 0 }))}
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
  const medios = useQuery({ queryKey: clavesCatalogos.medios, queryFn: listarMediosPago });
  const [editando, setEditando] = useState<MedioPago | "nuevo" | null>(null);

  return (
    <div className="max-w-3xl">
      <Encabezado
        titulo="Medios de pago"
        descripcion="Los marcados como efectivo se suman al dinero que debe haber en la caja"
      >
        <Boton onClick={() => setEditando("nuevo")}>Agregar medio</Boton>
      </Encabezado>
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
  const [errores, setErrores] = useState<Record<string, string>>({});
  const guardar = useMutation({
    mutationFn: (d: MedioPagoForm) => guardarMedioPago(sesion, medio?.id ?? null, d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: clavesCatalogos.medios });
      onCerrar();
    },
  });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const r = esquemaMedioPago.safeParse(datos);
    setErrores(r.success ? {} : erroresPorCampo(r.error.issues));
    if (r.success) guardar.mutate(r.data);
  };

  return (
    <Dialogo titulo={medio ? `Editar ${medio.nombre}` : "Nuevo medio de pago"} abierto onCerrar={onCerrar}>
      <form onSubmit={enviar}>
        <Campo etiqueta="Nombre" error={errores.nombre}>
          <input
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
