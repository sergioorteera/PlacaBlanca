import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import prettier from "eslint-config-prettier";
import globals from "globals";

/**
 * Reglas de capas (ver docs/ARQUITECTURA.md). Las dependencias solo van hacia abajo:
 *   app -> modulos -> ui / data -> core
 * ESLint falla si una capa importa algo que no le corresponde.
 */
const prohibir = (grupos) => ({
  "no-restricted-imports": ["error", { patterns: grupos }],
});

const capas = {
  core: {
    group: [
      "@/app/*",
      "@/modulos/*",
      "@/ui/*",
      "@/data/*",
      "react",
      "react-dom",
      "@tauri-apps/*",
      "@tanstack/*",
      "kysely",
    ],
    message: "core es lógica pura: no puede depender de React, Tauri, SQL ni de otras capas.",
  },
  data: {
    group: ["@/app/*", "@/modulos/*", "@/ui/*", "react", "react-dom", "@tanstack/*"],
    message: "data solo puede usar core: no conoce la interfaz.",
  },
  ui: {
    group: ["@/app/*", "@/modulos/*", "@/data/*", "@tauri-apps/*", "kysely"],
    message: "ui son componentes visuales reutilizables: no acceden a datos ni a módulos.",
  },
  modulos: {
    group: ["@/app/*", "@tauri-apps/*", "kysely", "@/data/base/*"],
    message: "Los módulos usan repositorios de data, no SQL ni Tauri directamente.",
  },
};

export default tseslint.config(
  { ignores: ["dist", "src-tauri", "node_modules"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx,js,mjs}"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  { files: ["src/core/**"], rules: prohibir([capas.core]) },
  { files: ["src/data/**"], rules: prohibir([capas.data]) },
  { files: ["src/ui/**"], rules: prohibir([capas.ui]) },
  { files: ["src/modulos/**"], rules: prohibir([capas.modulos]) },
  // El puente con Tauri es el único lugar de data que puede importar @tauri-apps.
  {
    files: ["src/data/repositorios/**"],
    rules: prohibir([capas.data, { group: ["@tauri-apps/*"], message: "Use el puente de data/plataforma." }]),
  },
  // Todo campo pasa por los componentes de ui (Entrada, EntradaPesos, EntradaFecha...): así
  // todos avisan mientras se escribe (máximo de caracteres, solo números, fechas fuera de rango).
  {
    files: ["src/modulos/**", "src/app/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXOpeningElement[name.name=/^(input|textarea)$/]",
          message:
            "Use Entrada, EntradaPesos, EntradaEntero, EntradaFecha, EntradaHora, EntradaTelefono o EntradaDocumento de @/ui: dan los avisos al usuario.",
        },
      ],
    },
  },
  prettier,
);
