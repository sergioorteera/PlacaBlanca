import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Aviso,
  Boton,
  Campo,
  Encabezado,
  Entrada,
  Guia,
  Tarjeta,
  claseEntrada,
  mensajeError,
} from "@/ui/componentes";
import { EntradaEntero } from "@/ui/entradas";
import { ahoraIso } from "@/core/fechas";
import {
  type ConfigImpresora,
  NUMERO_PAGINA_POR_DEFECTO,
  type PaginaCodigos,
  type TipoConexion,
  esquemaImpresora,
} from "@/core/impresion/configuracion";
import { vistaPrevia } from "@/core/impresion/documento";
import { plantillaPrueba } from "@/core/impresion/plantillas";
import { imprimirDocumento } from "@/data/repositorios/impresiones";
import { enEscritorio } from "@/data/plataforma/nativo";
import { guardarImpresora, obtenerParqueadero } from "@/data/repositorios/parqueadero";
import { claves, useImpresorasDisponibles, useParqueadero } from "@/modulos/parqueadero/consultas";
import { useSesion } from "@/modulos/acceso/sesion";

const NOMBRES_CONEXION: Record<TipoConexion, string> = {
  ninguna: "Sin impresora",
  usb: "USB directo (recomendado)",
  red: "Red (Ethernet o Wi-Fi)",
  spooler: "Cola de impresión de Windows",
  archivo: "Guardar en archivo",
};

const AYUDA_DESTINO: Partial<Record<TipoConexion, string>> = {
  red: "IP y puerto, por ejemplo 192.168.1.50:9100",
  archivo: "Ruta completa del archivo, por ejemplo C:\\PlacaBlanca\\prueba.bin",
};

const CONFIG_INICIAL: ConfigImpresora = {
  conexion: "ninguna",
  destino: "",
  anchoPapel: 80,
  paginaCodigos: "PC850",
  numeroPaginaCodigos: 2,
};

export function PantallaImpresora() {
  const activo = enEscritorio();
  const sesion = useSesion();
  const qc = useQueryClient();
  const parqueadero = useParqueadero();
  const disponibles = useImpresorasDisponibles();

  // Lo guardado viene de la base; lo que el usuario cambia se superpone encima.
  const guardada = useMemo<ConfigImpresora>(() => {
    const p = parqueadero.data;
    if (!p) return CONFIG_INICIAL;
    return {
      conexion: p.impresora_conexion,
      destino: p.impresora_destino,
      anchoPapel: p.ancho_papel,
      paginaCodigos: p.pagina_codigos,
      numeroPaginaCodigos: p.numero_pagina_codigos,
    };
  }, [parqueadero.data]);
  const [cambios, setCambios] = useState<Partial<ConfigImpresora>>({});
  const config: ConfigImpresora = { ...guardada, ...cambios };

  const validacion = esquemaImpresora.safeParse(config);
  const errorDestino = validacion.success
    ? undefined
    : validacion.error.issues.find((i) => i.path[0] === "destino")?.message;

  const guardar = useMutation({
    mutationFn: () => guardarImpresora(sesion, esquemaImpresora.parse(config)),
    onSuccess: () => qc.invalidateQueries({ queryKey: claves.parqueadero }),
  });

  const lineasPrueba = useMemo(() => {
    const p = parqueadero.data ?? {
      nombre: "Mi parqueadero",
      nit: "",
      direccion: "",
      telefono: "",
      leyenda_recibo: "Documento interno, no es factura",
    };
    return plantillaPrueba(p, config.anchoPapel, ahoraIso());
  }, [parqueadero.data, config.anchoPapel]);

  const probar = useMutation({
    mutationFn: async () => {
      await guardarImpresora(sesion, esquemaImpresora.parse(config));
      // Se arma al imprimir, con la hora y los datos actuales (la vista previa puede ser de antes).
      const p = await obtenerParqueadero();
      const lineas = plantillaPrueba(p, p.ancho_papel, ahoraIso());
      await imprimirDocumento(p, lineas, { tipo: "prueba", id: null, usuarioId: sesion?.usuario_id });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: claves.parqueadero }),
  });

  const cambiar = <K extends keyof ConfigImpresora>(campo: K, valor: ConfigImpresora[K]) => {
    guardar.reset();
    probar.reset();
    setCambios((c) => ({ ...c, [campo]: valor }));
  };

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-[1fr_auto] gap-6">
      <div>
        <Encabezado
          titulo="Impresora de recibos"
          descripcion="La impresora de tiquetes, recibos y cierres: cómo está conectada, el papel y una prueba."
        />
        <Guia
          pasos={[
            "Elija cómo está conectada la impresora de tiquetes y cuál es.",
            "Indique el ancho del papel (58 u 80 mm).",
            "Imprima la prueba. Si las tildes o la ñ salen mal, cambie la página de códigos.",
          ]}
        />
        <Tarjeta titulo="Conexión">
          <Campo
            etiqueta="Tipo de conexión"
            ayuda="USB si el cable va directo al equipo; Windows si la instaló con su controlador; red si tiene cable de red o wifi."
          >
            <select
              className={claseEntrada}
              value={config.conexion}
              onChange={(e) => {
                cambiar("conexion", e.target.value as TipoConexion);
                cambiar("destino", "");
              }}
            >
              {Object.entries(NOMBRES_CONEXION).map(([valor, nombre]) => (
                <option key={valor} value={valor}>
                  {nombre}
                </option>
              ))}
            </select>
          </Campo>

          {config.conexion === "usb" && (
            <Campo etiqueta="Impresora USB" error={errorDestino}>
              <select
                className={claseEntrada}
                value={config.destino}
                onChange={(e) => cambiar("destino", e.target.value)}
              >
                <option value="">Seleccione…</option>
                {disponibles.data?.usb.map((u) => (
                  <option key={u.ruta} value={u.ruta}>
                    {u.descripcion}
                  </option>
                ))}
              </select>
              {disponibles.data?.usb.length === 0 && (
                <span className="mt-1 block text-xs text-slate-500">
                  No se encontraron impresoras USB. Revise el cable y que esté encendida.
                </span>
              )}
            </Campo>
          )}

          {config.conexion === "spooler" && (
            <Campo etiqueta="Impresora de Windows" error={errorDestino}>
              <select
                className={claseEntrada}
                value={config.destino}
                onChange={(e) => cambiar("destino", e.target.value)}
              >
                <option value="">Seleccione…</option>
                {disponibles.data?.spooler.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </Campo>
          )}

          {(config.conexion === "red" || config.conexion === "archivo") && (
            <Campo etiqueta={AYUDA_DESTINO[config.conexion] ?? "Destino"} error={errorDestino}>
              <Entrada
                maxLength={120}
                className={claseEntrada}
                value={config.destino}
                onChange={(e) => cambiar("destino", e.target.value)}
              />
            </Campo>
          )}

          {(config.conexion === "usb" || config.conexion === "spooler") && (
            <Boton variante="secundario" onClick={() => disponibles.refetch()} disabled={!activo}>
              Buscar impresoras de nuevo
            </Boton>
          )}
        </Tarjeta>

        <Tarjeta titulo="Papel y caracteres">
          <div className="grid grid-cols-3 gap-4">
            <Campo etiqueta="Ancho del papel">
              <select
                className={claseEntrada}
                value={config.anchoPapel}
                onChange={(e) => cambiar("anchoPapel", Number(e.target.value) as 58 | 80)}
              >
                <option value={80}>80 mm (48 columnas)</option>
                <option value={58}>58 mm (32 columnas)</option>
              </select>
            </Campo>
            <Campo
              etiqueta="Página de códigos"
              ayuda="Cómo la impresora entiende tildes y ñ. Si salen símbolos raros en la prueba, cambie esta opción."
            >
              <select
                className={claseEntrada}
                value={config.paginaCodigos}
                onChange={(e) => {
                  const pagina = e.target.value as PaginaCodigos;
                  cambiar("paginaCodigos", pagina);
                  cambiar("numeroPaginaCodigos", NUMERO_PAGINA_POR_DEFECTO[pagina]);
                }}
              >
                <option value="PC850">PC850 (multilingüe)</option>
                <option value="WPC1252">Windows-1252</option>
              </select>
            </Campo>
            <Campo
              etiqueta="Número en la impresora"
              ayuda="Viene en la hoja de autoprueba de la impresora. Normalmente no hay que cambiarlo."
            >
              <EntradaEntero
                max={255}
                valor={config.numeroPaginaCodigos}
                onCambio={(n) => cambiar("numeroPaginaCodigos", n ?? 0)}
              />
            </Campo>
          </div>
          <p className="text-xs text-slate-500">
            Si las tildes o la ñ salen mal, cambie el número según el manual de la impresora. Epson usa 2 para
            PC850 y 16 para Windows-1252; algunas genéricas usan otros.
          </p>
        </Tarjeta>

        <div className="flex gap-3">
          <Boton
            variante="secundario"
            disabled={!activo || !validacion.success || guardar.isPending}
            onClick={() => guardar.mutate()}
          >
            Guardar
          </Boton>
          <Boton
            disabled={!activo || !validacion.success || config.conexion === "ninguna" || probar.isPending}
            onClick={() => probar.mutate()}
          >
            {probar.isPending ? "Imprimiendo…" : "Guardar e imprimir prueba"}
          </Boton>
        </div>
        {guardar.isSuccess && <Aviso tipo="exito">Configuración guardada.</Aviso>}
        {probar.isSuccess && (
          <Aviso tipo="exito">
            Prueba enviada. Revise que las tildes, el código de barras y el corte salgan bien.
          </Aviso>
        )}
        {(guardar.error || probar.error) && (
          <Aviso tipo="error">{mensajeError(guardar.error ?? probar.error)}</Aviso>
        )}
      </div>

      <div>
        <h2 className="mb-2 text-sm font-semibold text-slate-600">Vista previa</h2>
        <pre className="rounded border border-slate-300 bg-white p-3 font-mono text-[11px] leading-tight shadow-sm">
          {vistaPrevia(lineasPrueba, config.anchoPapel)}
        </pre>
      </div>
    </div>
  );
}
