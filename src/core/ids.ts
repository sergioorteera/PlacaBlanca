import { v7 } from "uuid";

/** Llaves primarias UUID v7: ordenadas por tiempo y sin choques si luego se unen varias sedes. */
export function nuevoId(): string {
  return v7();
}
