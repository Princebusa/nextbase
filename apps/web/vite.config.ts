import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { defineConfig, loadEnv, type Plugin } from "vite"

const packageRoot = fileURLToPath(new URL(".", import.meta.url))

function apiPublicConfig(apiUrl: string): Plugin {
  const send = (res: { setHeader: (name: string, value: string) => void; end: (body: string) => void }) => {
    res.setHeader("content-type", "application/json")
    res.end(JSON.stringify({ apiUrl }))
  }

  return {
    name: "api-public-config",
    configureServer(server) {
      server.middlewares.use("/api-public-config", (_req, res) => send(res))
    },
    configurePreviewServer(server) {
      server.middlewares.use("/api-public-config", (_req, res) => send(res))
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, resolve(packageRoot, "../.."), "")
  const port = Number(env.WEB_PORT || 3000)
  const apiUrl = env.PUBLIC_API_URL || "http://localhost:4000"

  return {
    envDir: "../..",
    resolve: {
      alias: { "@": resolve(packageRoot, "src") },
    },
    plugins: [react(), tailwindcss(), apiPublicConfig(apiUrl)],
    server: { port, strictPort: true },
    preview: { port, strictPort: true },
  }
})
