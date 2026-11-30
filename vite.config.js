import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Configura o Vite com React e Tailwind CSS v4
export default defineConfig({
  plugins: [react(), tailwindcss()],
});