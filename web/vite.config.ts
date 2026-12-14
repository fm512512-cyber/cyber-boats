import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Cross-origin isolation lets the Zama SDK use a WebAssembly thread pool inside its worker (much faster proofs).
// The same headers are set for production in vercel.json.
const isolation = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "credentialless",
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { headers: isolation },
  preview: { headers: isolation },
  worker: { format: "es" },
  define: { global: "globalThis" },
  optimizeDeps: { exclude: ["@zama-fhe/relayer-sdk"] },
});