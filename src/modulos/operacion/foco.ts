/**
 * Atajos F2 (entrada) y F4 (salida) desde cualquier pantalla: el marco pide el foco y navega a
 * Entradas y salidas; la pantalla lo toma al montarse o al recibir el aviso si ya estaba abierta.
 */
export type CampoOperacion = "entrada" | "salida";

const EVENTO = "placablanca:foco-operacion";
let pendiente: CampoOperacion | null = null;

export function pedirFoco(campo: CampoOperacion) {
  pendiente = campo;
  window.dispatchEvent(new Event(EVENTO));
}

/** Llama `enfocar` con el campo pedido, ahora si hay uno pendiente y cada vez que se pida otro. */
export function escucharFoco(enfocar: (campo: CampoOperacion) => void): () => void {
  const tomar = () => {
    if (!pendiente) return;
    const c = pendiente;
    pendiente = null;
    enfocar(c);
  };
  tomar();
  window.addEventListener(EVENTO, tomar);
  return () => window.removeEventListener(EVENTO, tomar);
}
