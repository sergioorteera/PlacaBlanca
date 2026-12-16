import { type FormEvent, useState } from "react";
import { esquemaNuevoUsuario } from "@/core/configuracion/esquemas";
import { Aviso, Boton, Campo, claseEntrada, erroresPorCampo, mensajeError } from "@/ui/componentes";
import { MarcoAcceso } from "./PantallaIngreso";
import { useCrearPrimerAdmin } from "./sesion";

/** Primera vez que se abre la app: se crea el administrador. */
export function PantallaPrimerAdmin() {
  const [datos, setDatos] = useState({ nombre: "", usuario: "", clave: "", confirmacion: "" });
  const [errores, setErrores] = useState<Record<string, string>>({});
  const crear = useCrearPrimerAdmin();

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const r = esquemaNuevoUsuario.safeParse({ ...datos, rol: "admin" });
    const err = r.success ? {} : erroresPorCampo(r.error.issues);
    if (datos.clave !== datos.confirmacion) err.confirmacion = "Las claves no coinciden";
    setErrores(err);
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
          <input maxLength={60} {...campo("nombre")} autoFocus />
        </Campo>
        <Campo etiqueta="Usuario para ingresar" error={errores.usuario}>
          <input maxLength={30} {...campo("usuario")} autoComplete="username" />
        </Campo>
        <Campo etiqueta="Clave" error={errores.clave}>
          <input maxLength={64} type="password" {...campo("clave")} autoComplete="new-password" />
        </Campo>
        <Campo etiqueta="Repita la clave" error={errores.confirmacion}>
          <input maxLength={64} type="password" {...campo("confirmacion")} autoComplete="new-password" />
        </Campo>
        <Boton type="submit" className="mt-2 w-full" disabled={crear.isPending}>
          Crear administrador e ingresar
        </Boton>
        {crear.error && <Aviso tipo="error">{mensajeError(crear.error)}</Aviso>}
      </form>
    </MarcoAcceso>
  );
}
