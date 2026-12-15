import { ahoraIso } from "@/core/fechas";
import { nuevoId } from "@/core/ids";
import { conexionDesdeConfig } from "@/core/impresion/configuracion";
import type { Linea } from "@/core/impresion/documento";
import type { TablaImpresiones } from "@/data/base/esquema";
import { nativo } from "@/data/plataforma/nativo";
import type { Parqueadero } from "@/data/repositorios/parqueadero";
import { db, enTransaccion } from "@/data/base/sql";

interface Documento {
  tipo: TablaImpresiones["documento_tipo"];
  id: string | null;
  esCopia?: boolean;
  usuarioId?: string | null;
}

/** Envía el documento a la impresora configurada y registra la impresión. */
export async function imprimirDocumento(p: Parqueadero, lineas: Linea[], doc: Documento) {
  const conexion = conexionDesdeConfig({ conexion: p.impresora_conexion, destino: p.impresora_destino });
  if (!conexion) throw new Error("No hay impresora configurada");
  await nativo.imprimir({
    conexion,
    pagina_codigos: p.pagina_codigos,
    numero_pagina_codigos: p.numero_pagina_codigos,
    lineas,
  });
  await enTransaccion([
    db.insertInto("impresiones").values({
      id: nuevoId(),
      documento_tipo: doc.tipo,
      documento_id: doc.id,
      es_copia: doc.esCopia ? 1 : 0,
      fecha: ahoraIso(),
      usuario_id: doc.usuarioId ?? null,
    }),
  ]);
}
