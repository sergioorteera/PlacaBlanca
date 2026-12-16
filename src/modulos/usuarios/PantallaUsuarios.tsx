import { type FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type NuevoUsuarioForm, esquemaNuevoUsuario } from "@/core/configuracion/esquemas";
import { formatearFechaHora } from "@/core/fechas";
import { NOMBRE_ROL, type Rol } from "@/core/permisos";
import { validarNombrePersona } from "@/core/validacion/colombia";
import {
  type Usuario,
  actualizarUsuario,
  crearUsuario,
  listarUsuarios,
  restablecerClave,
} from "@/data/repositorios/usuarios";
import { clavesSesion, useSesion } from "@/modulos/acceso/sesion";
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

const claveUsuarios = ["usuarios"] as const;

export function PantallaUsuarios() {
  const sesion = useSesion();
  const usuarios = useQuery({ queryKey: claveUsuarios, queryFn: () => listarUsuarios(sesion) });
  const [creando, setCreando] = useState(false);
  const [editando, setEditando] = useState<Usuario | null>(null);
  const [clave, setClave] = useState<Usuario | null>(null);

  return (
    <div className="mx-auto max-w-4xl">
      <Encabezado
        titulo="Usuarios"
        descripcion="El cajero registra entradas, salidas y cobros. El administrador además configura, anula y ve la contabilidad."
      >
        <Boton onClick={() => setCreando(true)}>Agregar usuario</Boton>
      </Encabezado>
      <Guia>
        Cada persona que usa PlacaBlanca debe tener su propio usuario: así cada cobro y cada cierre de caja
        queda a nombre de quien lo hizo. Cuando alguien deja de trabajar, desactívelo en lugar de compartir su
        clave con otra persona.
      </Guia>
      <Tabla columnas={["Nombre", "Usuario", "Rol", "Estado", "Creado", ""]}>
        {usuarios.data?.map((u) => (
          <tr key={u.id}>
            <Celda>
              {u.nombre}
              {u.id === sesion?.usuario_id && <span className="ml-2 text-xs text-slate-400">(usted)</span>}
            </Celda>
            <Celda className="font-mono">{u.usuario}</Celda>
            <Celda>
              <Insignia tono={u.rol === "admin" ? "azul" : "gris"}>{NOMBRE_ROL[u.rol]}</Insignia>
            </Celda>
            <Celda>
              {u.activo ? <Insignia tono="verde">Activo</Insignia> : <Insignia>Inactivo</Insignia>}
            </Celda>
            <Celda className="text-slate-500">{formatearFechaHora(u.creado_en)}</Celda>
            <Celda className="space-x-2 text-right whitespace-nowrap">
              <Boton variante="secundario" onClick={() => setEditando(u)}>
                Editar
              </Boton>
              {u.id !== sesion?.usuario_id && (
                <Boton variante="secundario" onClick={() => setClave(u)}>
                  Nueva clave
                </Boton>
              )}
            </Celda>
          </tr>
        ))}
      </Tabla>
      {usuarios.error && <Aviso tipo="error">{mensajeError(usuarios.error)}</Aviso>}
      {creando && <DialogoNuevo onCerrar={() => setCreando(false)} />}
      {editando && <DialogoEditar key={editando.id} usuario={editando} onCerrar={() => setEditando(null)} />}
      {clave && <DialogoClave key={clave.id} usuario={clave} onCerrar={() => setClave(null)} />}
    </div>
  );
}

function SelectorRol({ valor, onCambio }: { valor: Rol; onCambio: (r: Rol) => void }) {
  return (
    <Campo
      etiqueta="Rol"
      ayuda="Cajero: entradas, salidas, cobros, mensualidades y su turno. Administrador: además configura, anula, cierra turnos de otros y ve la contabilidad."
    >
      <select className={claseEntrada} value={valor} onChange={(e) => onCambio(e.target.value as Rol)}>
        <option value="cajero">{NOMBRE_ROL.cajero}</option>
        <option value="admin">{NOMBRE_ROL.admin}</option>
      </select>
    </Campo>
  );
}

function DialogoNuevo({ onCerrar }: { onCerrar: () => void }) {
  const sesion = useSesion();
  const qc = useQueryClient();
  const [datos, setDatos] = useState<NuevoUsuarioForm>({ nombre: "", usuario: "", clave: "", rol: "cajero" });
  const [intentado, setIntentado] = useState(false);
  const crear = useMutation({
    mutationFn: (u: NuevoUsuarioForm) => crearUsuario(sesion, u),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: claveUsuarios });
      onCerrar();
    },
  });
  // Después del primer intento de guardar, los errores se actualizan mientras se corrige.
  const errores = intentado ? erroresDe(esquemaNuevoUsuario.safeParse(datos)) : {};
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    setIntentado(true);
    const r = esquemaNuevoUsuario.safeParse(datos);
    if (r.success) crear.mutate(r.data);
  };
  const campo = (k: "nombre" | "usuario" | "clave") => ({
    className: claseEntrada,
    value: datos[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDatos((d) => ({ ...d, [k]: e.target.value })),
  });

  return (
    <Dialogo titulo="Nuevo usuario" abierto onCerrar={onCerrar}>
      <form onSubmit={enviar}>
        <Campo etiqueta="Nombre completo" error={errores.nombre}>
          <Entrada maxLength={60} {...campo("nombre")} autoFocus />
        </Campo>
        <Campo etiqueta="Usuario para ingresar" error={errores.usuario}>
          <Entrada maxLength={30} {...campo("usuario")} autoComplete="off" />
        </Campo>
        <Campo etiqueta="Clave inicial (la persona puede cambiarla después)" error={errores.clave}>
          <Entrada maxLength={64} type="password" {...campo("clave")} autoComplete="new-password" />
        </Campo>
        <SelectorRol valor={datos.rol} onCambio={(rol) => setDatos((d) => ({ ...d, rol }))} />
        {crear.error && <Aviso tipo="error">{mensajeError(crear.error)}</Aviso>}
        <AccionesDialogo>
          <Boton type="button" variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" disabled={crear.isPending}>
            Crear usuario
          </Boton>
        </AccionesDialogo>
      </form>
    </Dialogo>
  );
}

function DialogoEditar({ usuario, onCerrar }: { usuario: Usuario; onCerrar: () => void }) {
  const sesion = useSesion();
  const qc = useQueryClient();
  const [nombre, setNombre] = useState(usuario.nombre);
  const [rol, setRol] = useState<Rol>(usuario.rol);
  const [activo, setActivo] = useState(usuario.activo === 1);
  const esUsted = usuario.id === sesion?.usuario_id;
  // Los nombres guardados antes de esta regla se pueden dejar como están.
  const errorNombre = nombre === usuario.nombre ? null : validarNombrePersona(nombre);
  const guardar = useMutation({
    mutationFn: () =>
      actualizarUsuario(sesion, { id: usuario.id, nombre: nombre.trim().replace(/\s+/g, " "), rol, activo }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: claveUsuarios });
      qc.invalidateQueries({ queryKey: clavesSesion.sesion });
      onCerrar();
    },
  });

  return (
    <Dialogo titulo={`Editar ${usuario.usuario}`} abierto onCerrar={onCerrar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          guardar.mutate();
        }}
      >
        <Campo etiqueta="Nombre completo" error={errorNombre ?? undefined}>
          <Entrada
            maxLength={60}
            className={claseEntrada}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            autoFocus
          />
        </Campo>
        {esUsted ? (
          <p className="mb-3 text-sm text-slate-500">
            No puede cambiar su propio rol ni desactivarse. Pídaselo a otro administrador.
          </p>
        ) : (
          <>
            <SelectorRol valor={rol} onCambio={setRol} />
            <Casilla etiqueta="Activo (puede ingresar)" marcada={activo} onCambio={setActivo} />
          </>
        )}
        {guardar.error && <Aviso tipo="error">{mensajeError(guardar.error)}</Aviso>}
        <AccionesDialogo>
          <Boton type="button" variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" disabled={!!errorNombre || guardar.isPending}>
            Guardar
          </Boton>
        </AccionesDialogo>
      </form>
    </Dialogo>
  );
}

function DialogoClave({ usuario, onCerrar }: { usuario: Usuario; onCerrar: () => void }) {
  const sesion = useSesion();
  const [clave, setClave] = useState("");
  const cambiar = useMutation({ mutationFn: () => restablecerClave(sesion, usuario.id, clave) });

  return (
    <Dialogo titulo={`Nueva clave para ${usuario.nombre}`} abierto onCerrar={onCerrar}>
      {cambiar.isSuccess ? (
        <>
          <Aviso tipo="exito">Clave cambiada. Entréguesela a {usuario.nombre} para que ingrese.</Aviso>
          <AccionesDialogo>
            <Boton onClick={onCerrar}>Listo</Boton>
          </AccionesDialogo>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            cambiar.mutate();
          }}
        >
          <Campo etiqueta="Clave nueva (mínimo 4 caracteres)">
            <Entrada
              maxLength={64}
              type="password"
              className={claseEntrada}
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              autoFocus
              autoComplete="new-password"
            />
          </Campo>
          {cambiar.error && <Aviso tipo="error">{mensajeError(cambiar.error)}</Aviso>}
          <AccionesDialogo>
            <Boton type="button" variante="secundario" onClick={onCerrar}>
              Cancelar
            </Boton>
            <Boton type="submit" disabled={clave.length < 4 || cambiar.isPending}>
              Cambiar clave
            </Boton>
          </AccionesDialogo>
        </form>
      )}
    </Dialogo>
  );
}
