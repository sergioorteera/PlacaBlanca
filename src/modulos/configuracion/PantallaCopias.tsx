/**
 * Copias de seguridad: la aplicación hace una al día sola (al iniciar sesión y al cerrar un
 * turno). Aquí el administrador hace una cuando quiera, elige una carpeta adicional (USB o
 * nube) y restaura una copia.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type Copia, enEscritorio, nativo } from "@/data/plataforma/nativo";
import { guardarCarpetaCopias } from "@/data/repositorios/parqueadero";
import { clavesSesion, useSesion } from "@/modulos/acceso/sesion";
import { claves, useParqueadero } from "@/modulos/parqueadero/consultas";
import {
  AccionesDialogo,
  Aviso,
  Boton,
  Celda,
  Dialogo,
  Encabezado,
  FilaVacia,
  Guia,
  Tabla,
  Tarjeta,
  mensajeError,
} from "@/ui/componentes";

const claveCopias = ["copias"] as const;

function formatearTamano(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function formatearMs(ms: number): string {
  const f = new Date(ms);
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${dos(f.getDate())}/${dos(f.getMonth() + 1)}/${f.getFullYear()} ${dos(f.getHours())}:${dos(f.getMinutes())}`;
}

export function PantallaCopias() {
  const sesion = useSesion();
  const qc = useQueryClient();
  const parqueadero = useParqueadero();
  const copias = useQuery({ queryKey: claveCopias, queryFn: nativo.listarCopias, enabled: enEscritorio() });
  const [restaurando, setRestaurando] = useState<{ ruta: string; nombre: string } | null>(null);

  const crear = useMutation({
    mutationFn: nativo.crearCopia,
    onSuccess: () => void qc.invalidateQueries({ queryKey: claveCopias }),
  });
  const abrirCarpeta = useMutation({ mutationFn: nativo.abrirCarpetaCopias });
  const carpeta = useMutation({
    mutationFn: (c: string) => guardarCarpetaCopias(sesion, c),
    onSuccess: () => void qc.invalidateQueries({ queryKey: claves.parqueadero }),
  });
  const elegirCarpeta = useMutation({
    mutationFn: async () => {
      const c = await nativo.elegirCarpeta("Carpeta para las copias de seguridad");
      if (c) await carpeta.mutateAsync(c);
    },
  });
  const elegirArchivo = useMutation({
    mutationFn: async () => {
      const a = await nativo.elegirArchivo("Copia de seguridad de PlacaBlanca", {
        nombre: "Copia de PlacaBlanca",
        extensiones: ["db"],
      });
      if (a) setRestaurando({ ruta: a, nombre: a });
    },
  });

  const extra = parqueadero.data?.carpeta_copias ?? "";
  const error =
    copias.error ??
    crear.error ??
    abrirCarpeta.error ??
    carpeta.error ??
    elegirCarpeta.error ??
    elegirArchivo.error;

  return (
    <div className="mx-auto max-w-5xl">
      <Encabezado
        titulo="Copias de seguridad"
        descripcion="PlacaBlanca hace una copia al día, sola, y guarda las últimas 30. Guarde también una fuera de este equipo: en una memoria USB o en una carpeta de OneDrive o Google Drive."
      >
        <Boton type="button" variante="secundario" onClick={() => abrirCarpeta.mutate()}>
          Abrir carpeta
        </Boton>
        <Boton type="button" onClick={() => crear.mutate()} disabled={crear.isPending}>
          {crear.isPending ? "Copiando…" : "Hacer copia ahora"}
        </Boton>
      </Encabezado>
      <Guia>
        Una copia de seguridad guarda todo: entradas, cobros, cierres, mensualidades, usuarios y la
        configuración. Si el equipo se daña o se borra la base, la restaura desde aquí. Lo más importante es
        elegir una carpeta adicional en una USB o en la nube, para que haya una copia fuera de este
        computador.
      </Guia>
      {crear.data && (
        <Aviso tipo="exito">
          Copia guardada.
          {crear.data.extra && <> También quedó en {crear.data.extra}.</>}
        </Aviso>
      )}
      {crear.data?.aviso && <Aviso tipo="error">No quedó en la carpeta adicional: {crear.data.aviso}</Aviso>}
      {error && <Aviso tipo="error">{mensajeError(error)}</Aviso>}

      <Tarjeta titulo="Carpeta adicional (USB o nube)">
        <p className="mb-3 text-sm text-slate-600">
          {extra ? (
            <>
              Cada copia se guarda también en <span className="font-mono break-all">{extra}</span>.
            </>
          ) : (
            "No hay carpeta adicional. Si el disco de este equipo falla, las copias se pierden con él."
          )}
        </p>
        <div className="flex gap-2">
          <Boton
            type="button"
            variante="secundario"
            onClick={() => elegirCarpeta.mutate()}
            disabled={elegirCarpeta.isPending}
          >
            {extra ? "Cambiar carpeta…" : "Elegir carpeta…"}
          </Boton>
          {extra && (
            <Boton type="button" variante="secundario" onClick={() => carpeta.mutate("")}>
              Quitar
            </Boton>
          )}
        </div>
      </Tarjeta>

      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Copias en este equipo</h2>
        <Boton type="button" variante="secundario" onClick={() => elegirArchivo.mutate()}>
          Restaurar desde un archivo…
        </Boton>
      </div>
      <Tabla columnas={["Fecha", "Archivo", "Tamaño", ""]}>
        {(copias.data ?? []).map((c: Copia) => (
          <tr key={c.ruta}>
            <Celda className="whitespace-nowrap">{formatearMs(c.fecha_ms)}</Celda>
            <Celda className="font-mono text-xs">{c.nombre}</Celda>
            <Celda className="whitespace-nowrap">{formatearTamano(c.bytes)}</Celda>
            <Celda className="text-right">
              <Boton type="button" variante="secundario" onClick={() => setRestaurando(c)}>
                Restaurar
              </Boton>
            </Celda>
          </tr>
        ))}
        {copias.data?.length === 0 && (
          <FilaVacia>
            Aún no hay copias. La primera se hace sola al iniciar sesión, o ahora con Hacer copia ahora.
          </FilaVacia>
        )}
      </Tabla>
      {restaurando && <DialogoRestaurar copia={restaurando} onCerrar={() => setRestaurando(null)} />}
    </div>
  );
}

function DialogoRestaurar({
  copia,
  onCerrar,
}: {
  copia: { ruta: string; nombre: string };
  onCerrar: () => void;
}) {
  const qc = useQueryClient();
  const restaurar = useMutation({
    mutationFn: () => nativo.restaurarCopia(copia.ruta),
    onSuccess: () => {
      // La capa nativa ya cerró la sesión: los usuarios y claves pueden ser otros.
      qc.setQueryData(clavesSesion.sesion, null);
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== clavesSesion.sesion[0] });
    },
  });
  return (
    <Dialogo titulo="Restaurar copia" abierto onCerrar={onCerrar}>
      <p className="mb-3 text-sm">
        Todo lo que hay ahora se reemplaza por la copia{" "}
        <span className="font-mono break-all">{copia.nombre}</span>: entradas, pagos, cierres, usuarios y
        configuración. Lo registrado después de esa copia se pierde.
      </p>
      <p className="mb-3 text-sm">
        Antes de restaurar, PlacaBlanca guarda una copia de lo que hay, por si necesita volver atrás. Después
        tendrá que iniciar sesión de nuevo.
      </p>
      {restaurar.error && <Aviso tipo="error">{mensajeError(restaurar.error)}</Aviso>}
      <AccionesDialogo>
        <Boton type="button" variante="secundario" onClick={onCerrar} disabled={restaurar.isPending}>
          Cancelar
        </Boton>
        <Boton
          type="button"
          variante="peligro"
          onClick={() => restaurar.mutate()}
          disabled={restaurar.isPending}
        >
          {restaurar.isPending ? "Restaurando…" : "Restaurar"}
        </Boton>
      </AccionesDialogo>
    </Dialogo>
  );
}
