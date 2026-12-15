import { type FormEvent, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type DatosParqueaderoForm, esquemaParqueadero } from "@/core/configuracion/esquemas";
import { guardarDatosParqueadero } from "@/data/repositorios/parqueadero";
import { useSesion } from "@/modulos/acceso/sesion";
import { claves, useParqueadero } from "@/modulos/parqueadero/consultas";
import {
  Aviso,
  Boton,
  Campo,
  Encabezado,
  Tarjeta,
  claseEntrada,
  erroresPorCampo,
  mensajeError,
  numeroDe,
} from "@/ui/componentes";

export function PantallaParqueadero() {
  const parqueadero = useParqueadero();
  if (!parqueadero.data) return <></>;
  // Se monta con los datos guardados; al guardar, se vuelve a montar con los nuevos.
  return <Formulario key={JSON.stringify(parqueadero.data)} inicial={parqueadero.data} />;
}

function Formulario({ inicial }: { inicial: DatosParqueaderoForm }) {
  const sesion = useSesion();
  const qc = useQueryClient();
  const [datos, setDatos] = useState<DatosParqueaderoForm>({
    nombre: inicial.nombre,
    nit: inicial.nit,
    direccion: inicial.direccion,
    telefono: inicial.telefono,
    leyenda_recibo: inicial.leyenda_recibo,
    minutos_bloqueo: inicial.minutos_bloqueo,
  });
  const [errores, setErrores] = useState<Record<string, string>>({});
  const guardar = useMutation({
    mutationFn: (d: DatosParqueaderoForm) => guardarDatosParqueadero(sesion, d),
    onSuccess: () => qc.invalidateQueries({ queryKey: claves.parqueadero }),
  });

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const r = esquemaParqueadero.safeParse(datos);
    setErrores(r.success ? {} : erroresPorCampo(r.error.issues));
    if (r.success) guardar.mutate(r.data);
  };
  const texto = (k: keyof DatosParqueaderoForm) => ({
    className: claseEntrada,
    value: String(datos[k]),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      guardar.reset();
      setDatos((d) => ({ ...d, [k]: e.target.value }));
    },
  });

  return (
    <form onSubmit={enviar} className="max-w-2xl">
      <Encabezado
        titulo="Datos del parqueadero"
        descripcion="Aparecen en el encabezado de tiquetes y recibos"
      />
      <Tarjeta titulo="Negocio">
        <Campo etiqueta="Nombre" error={errores.nombre}>
          <input {...texto("nombre")} />
        </Campo>
        <div className="grid grid-cols-2 gap-4">
          <Campo etiqueta="NIT" error={errores.nit}>
            <input {...texto("nit")} placeholder="900123456-7" />
          </Campo>
          <Campo etiqueta="Teléfono" error={errores.telefono}>
            <input {...texto("telefono")} />
          </Campo>
        </div>
        <Campo etiqueta="Dirección" error={errores.direccion}>
          <input {...texto("direccion")} />
        </Campo>
        <Campo etiqueta="Leyenda al final del recibo" error={errores.leyenda_recibo}>
          <input {...texto("leyenda_recibo")} />
        </Campo>
      </Tarjeta>
      <Tarjeta titulo="Seguridad">
        <Campo
          etiqueta="Cerrar la sesión tras estos minutos sin uso (0 = nunca)"
          error={errores.minutos_bloqueo}
        >
          <input
            type="number"
            min={0}
            max={480}
            className={claseEntrada}
            value={datos.minutos_bloqueo}
            onChange={(e) => {
              guardar.reset();
              setDatos((d) => ({ ...d, minutos_bloqueo: numeroDe(e.target.value) ?? 0 }));
            }}
          />
        </Campo>
      </Tarjeta>
      <Boton type="submit" disabled={guardar.isPending}>
        Guardar
      </Boton>
      {guardar.isSuccess && <Aviso tipo="exito">Datos guardados.</Aviso>}
      {guardar.error && <Aviso tipo="error">{mensajeError(guardar.error)}</Aviso>}
    </form>
  );
}
