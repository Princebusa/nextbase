import { PrismaClient } from "@prisma/client"
import { config } from "../config.js"

const databaseUrl =
  config.databaseUrl || "postgresql://postgres:postgres@127.0.0.1:5432/ampere_support"

export const prisma = new PrismaClient({
  datasources: { db: { url: databaseUrl } },
})
