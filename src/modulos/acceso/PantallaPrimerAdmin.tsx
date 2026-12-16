import { type FormEvent, useState } from "react";
import { esquemaNuevoUsuario } from "@/core/configuracion/esquemas";
import { Aviso, Boton, Campo, Entrada, claseEntrada, erroresDe, mensajeError } from "@/ui/componentes";
import { MarcoAcceso } from "./PantallaIngreso";
import { useCrearPrimerAdmin } from "./sesion";

/** Primera vez que se abre la app: se crea el administrador. */
export function PantallaPrimerAdmin() {
  const [datos, setDatos] = useState({ nombre: "", usuario: "", clave: "", confirmacion: "" });
  const [intentado, setIntentado] = useState(false);
  const crear = useCrearPrimerAdmin();

  const revisar = () => {
    const r = esquemaNuevoUsuario.safeParse({ ...datos, rol: "admin" });
    const err = erroresDe(r);
    if (datos.clave !== datos.confirmacion) err.confirmacion = "Las claves no coinciden";
    return { r, err };
  };
  // Después del primer intento, los errores se actualizan mientras se corrige.
  const errores = intentado ? revisar().err : {};
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    setIntentado(true);
    const { r, err } = revisar();
    if (r.success && !err.confirmacion) crear.mutate(r.data);
  };

  const campo = (k: keyof typeof datos) => ({
    className: claseEntrada,
    value: datos[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDatos((d) => ({ ...d, [k]: e.target.value })),
  });

  return (
    <MarcoAcceso titulo="Bienvenido. Cree el usuario administrador">
      <p className="mb-4 text-sm text-slate-600">
        El administrador configura el parqueadero, las tarifas y los usuarios de los cajeros. Guarde bien esta
        clave.
      </p>
      <form onSubmit={enviar}>
        <Campo etiqueta="Nombre completo" error={errores.nombre}>
          <Entrada maxLength={60} {...campo("nombre")} autoFocus />
        </Campo>
        <Campo etiqueta="Usuario para ingresar" error={errores.usuario}>
          <Entrada maxLength={30} {...campo("usuario")} autoComplete="username" />
        </Campo>
        <Campo etiqueta="Clave" error={errores.clave}>
          <Entrada maxLength={64} type="password" {...campo("clave")} autoComplete="new-password" />
        </Campo>
        <Campo etiqueta="Repita la clave" error={errores.confirmacion}>
          <Entrada maxLength={64} type="password" {...campo("confirmacion")} autoComplete="new-password" />
        </Campo>
        <Boton type="submit" className="mt-2 w-full" disabled={crear.isPending}>
          Crear administrador e ingresar
        </Boton>
        {crear.error && <Aviso tipo="error">{mensajeError(crear.error)}</Aviso>}
      </form>
    </MarcoAcceso>
  );
}
