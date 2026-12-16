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
  Entrada,
  Guia,
  Tarjeta,
  claseEntrada,
  erroresDe,
  mensajeError,
} from "@/ui/componentes";
import { validarNitOCedula } from "@/core/validacion/colombia";
import { EntradaDocumento, EntradaEntero, EntradaTelefono } from "@/ui/entradas";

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
  const [intentado, setIntentado] = useState(false);
  const guardar = useMutation({
    mutationFn: (d: DatosParqueaderoForm) => guardarDatosParqueadero(sesion, d),
    onSuccess: () => qc.invalidateQueries({ queryKey: claves.parqueadero }),
  });

  const poner = <K extends keyof DatosParqueaderoForm>(k: K, v: DatosParqueaderoForm[K]) => {
    guardar.reset();
    setDatos((d) => ({ ...d, [k]: v }));
  };
  // Después del primer intento de guardar, los errores se actualizan mientras se corrige.
  const errores = intentado ? erroresDe(esquemaParqueadero.safeParse(datos)) : {};
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    setIntentado(true);
    const r = esquemaParqueadero.safeParse(datos);
    if (r.success) guardar.mutate(r.data);
  };
  const texto = (k: keyof DatosParqueaderoForm, maxLength: number) => ({
    className: claseEntrada,
    maxLength,
    value: String(datos[k]),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      guardar.reset();
      setDatos((d) => ({ ...d, [k]: e.target.value }));
    },
  });

  return (
    <form onSubmit={enviar} className="mx-auto max-w-2xl">
      <Encabezado
        titulo="Datos del parqueadero"
        descripcion="Aparecen en el encabezado de tiquetes y recibos"
      />
      <Guia>
        Estos datos salen en la parte de arriba de cada tiquete, recibo y cierre de caja. Revíselos antes de
        empezar a operar.
      </Guia>
      <Tarjeta titulo="Negocio">
        <Campo etiqueta="Nombre" error={errores.nombre}>
          <Entrada {...texto("nombre", 60)} />
        </Campo>
        <div className="grid grid-cols-2 gap-4">
          <Campo etiqueta="NIT o cédula" error={errores.nit}>
            <EntradaDocumento
              largoMaximo={12}
              validar={validarNitOCedula}
              placeholder="900123456-8"
              valor={datos.nit}
              onCambio={(v) => poner("nit", v)}
            />
          </Campo>
          <Campo etiqueta="Teléfono" error={errores.telefono}>
            <EntradaTelefono valor={datos.telefono} onCambio={(v) => poner("telefono", v)} />
          </Campo>
        </div>
        <Campo etiqueta="Dirección" error={errores.direccion}>
          <Entrada {...texto("direccion", 120)} />
        </Campo>
        <Campo
          etiqueta="Leyenda al final del recibo"
          error={errores.leyenda_recibo}
          ayuda="Un mensaje corto para el cliente, por ejemplo el horario o una nota legal."
        >
          <Entrada {...texto("leyenda_recibo", 200)} />
        </Campo>
      </Tarjeta>
      <Tarjeta titulo="Seguridad">
        <Campo
          etiqueta="Cerrar la sesión tras estos minutos sin uso (0 = nunca)"
          error={errores.minutos_bloqueo}
        >
          <EntradaEntero
            max={480}
            sufijo="min"
            valor={datos.minutos_bloqueo}
            onCambio={(n) => poner("minutos_bloqueo", n ?? 0)}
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
