import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { defineConfig, loadEnv, type Plugin } from "vite"

const packageRoot = fileURLToPath(new URL(".", import.meta.url))

function apiPublicConfig(apiUrl: string): Plugin {
  const body = JSON.stringify({ apiUrl })
  const send = (res: { setHeader: (name: string, value: string) => void; end: (body: string) => void }) => {
    res.setHeader("content-type", "application/json")
    res.end(body)
  }

  return {
    name: "api-public-config",
    configureServer(server) {
      server.middlewares.use("/api-public-config", (_req, res) => send(res))
    },
    configurePreviewServer(server) {
      server.middlewares.use("/api-public-config", (_req, res) => send(res))
    },
    // Vercel serves the static build only. Ship the same JSON the SPA already fetches.
    writeBundle(options) {
      const outDir = options.dir ?? resolve(packageRoot, "dist")
      writeFileSync(resolve(outDir, "api-public-config.json"), body)
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, resolve(packageRoot, "../.."), "")
  const port = Number(env.WEB_PORT || 3000)
  const apiUrl = (env.PUBLIC_API_URL || "http://localhost:4000").replace(/\/$/, "")

  return {
    envDir: "../..",
    resolve: {
      alias: { "@": resolve(packageRoot, "src") },
    },
    define: {
      "import.meta.env.PUBLIC_API_URL": JSON.stringify(apiUrl),
    },
    plugins: [react(), tailwindcss(), apiPublicConfig(apiUrl)],
    server: { port, strictPort: true },
    preview: { port, strictPort: true },
  }
})
