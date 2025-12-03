import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";

export default defineConfig({
    base: './', // ensure paths are relative in the final build
    plugins: [
        react(),
    ].filter(Boolean),
    resolve: {
        extensions: ['.js', '.jsx', '.ts', '.tsx'],
    },
    publicDir: 'public',

    build: {
        outDir: '../dist_electron/frontend',
    },
    server: {
        port: 3000,
    },
});