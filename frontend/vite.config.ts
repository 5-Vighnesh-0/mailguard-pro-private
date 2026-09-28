import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Flask runs the API on :5002 in development (python app.py).
    // If app.py had to pick another port, run: API_PORT=5003 npm run dev
    proxy: { "/api": `http://127.0.0.1:${process.env.API_PORT ?? "5002"}` },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
    chunkSizeWarningLimit: 700,
  },
});
