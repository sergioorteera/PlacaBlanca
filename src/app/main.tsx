import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ProveedorGuias } from "@/ui/componentes";
import { Acceso } from "./Acceso";
import "@/ui/estilos.css";

const clienteConsultas = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <QueryClientProvider client={clienteConsultas}>
      <ProveedorGuias>
        <Acceso />
      </ProveedorGuias>
    </QueryClientProvider>
  </React.StrictMode>,
);
