import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import dotenv from "dotenv"

const here = dirname(fileURLToPath(import.meta.url))
const envFile = resolve(here, "../../../.env")
if (existsSync(envFile)) dotenv.config({ path: envFile })

const [command, ...args] = process.argv.slice(2)
if (!command) {
  console.error("usage: node scripts/with-root-env.mjs <command> [args...]")
  process.exit(1)
}

const executable =
  command === "prisma"
    ? process.execPath
    : command
const commandArgs =
  command === "prisma"
    ? [resolvePrismaEntry(), ...args]
    : args

const nodeOptions = [process.env.NODE_OPTIONS, "--dns-result-order=ipv4first"].filter(Boolean).join(" ")

const child = spawn(executable, commandArgs, {
  stdio: "inherit",
  env: {
    ...process.env,
    CI: process.env.CI ?? "1",
    NODE_OPTIONS: nodeOptions,
  },
})

function resolvePrismaEntry() {
  const candidates = [
    resolve(here, "../node_modules/prisma/build/index.js"),
    resolve(here, "../../../node_modules/prisma/build/index.js"),
  ]
  const entry = candidates.find((path) => existsSync(path))
  if (!entry) {
    console.error("prisma is not installed. Run npm install from the repo root.")
    process.exit(1)
  }
  return entry
}

child.on("exit", (code, signal) => {
  if (signal) process.exit(1)
  process.exit(code ?? 1)
})
