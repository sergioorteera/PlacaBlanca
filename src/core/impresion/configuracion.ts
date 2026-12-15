import { z } from "zod";

export type TipoConexion = "ninguna" | "usb" | "red" | "spooler" | "archivo";

/** Conexión tal como la entiende la capa nativa (ver src-tauri/src/impresion/transporte.rs). */
export type Conexion =
  | { tipo: "usb"; ruta: string }
  | { tipo: "red"; host: string; puerto: number }
  | { tipo: "spooler"; nombre: string }
  | { tipo: "archivo"; ruta: string };

export type PaginaCodigos = "PC850" | "WPC1252";

/** Número de página de códigos más común en Epson y compatibles. Cada marca puede numerar distinto. */
export const NUMERO_PAGINA_POR_DEFECTO: Record<PaginaCodigos, number> = {
  PC850: 2,
  WPC1252: 16,
};

const destinoRed = z
  .string()
  .trim()
  .regex(/^[\w.-]+(:\d{1,5})?$/, "Escriba la IP o nombre de la impresora, por ejemplo 192.168.1.50:9100");

export const esquemaImpresora = z
  .object({
    conexion: z.enum(["ninguna", "usb", "red", "spooler", "archivo"]),
    destino: z.string().trim(),
    anchoPapel: z.union([z.literal(58), z.literal(80)]),
    paginaCodigos: z.enum(["PC850", "WPC1252"]),
    numeroPaginaCodigos: z.number().int().min(0).max(255),
  })
  .superRefine((v, ctx) => {
    if (v.conexion === "ninguna") return;
    if (!v.destino) {
      ctx.addIssue({ code: "custom", path: ["destino"], message: "Falta indicar la impresora" });
      return;
    }
    if (v.conexion === "red") {
      const r = destinoRed.safeParse(v.destino);
      if (!r.success) {
        ctx.addIssue({ code: "custom", path: ["destino"], message: r.error.issues[0].message });
        return;
      }
      const puerto = v.destino.split(":")[1];
      if (puerto !== undefined && (Number(puerto) < 1 || Number(puerto) > 65535)) {
        ctx.addIssue({ code: "custom", path: ["destino"], message: "El puerto debe estar entre 1 y 65535" });
      }
    }
  });

export type ConfigImpresora = z.infer<typeof esquemaImpresora>;

/** Convierte la configuración guardada en la conexión que usa Rust. `null` si no hay impresora. */
export function conexionDesdeConfig(c: Pick<ConfigImpresora, "conexion" | "destino">): Conexion | null {
  switch (c.conexion) {
    case "ninguna":
      return null;
    case "usb":
      return { tipo: "usb", ruta: c.destino };
    case "spooler":
      return { tipo: "spooler", nombre: c.destino };
    case "archivo":
      return { tipo: "archivo", ruta: c.destino };
    case "red": {
      const [host, puerto] = c.destino.split(":");
      return { tipo: "red", host, puerto: puerto ? Number(puerto) : 9100 };
    }
  }
}
