import { prisma } from "../db/client.js"
import { ingestDocumentation } from "./index-docs.js"

try {
  const result = await ingestDocumentation()
  console.log(JSON.stringify(result))
  await prisma.$disconnect()
} catch (error) {
  console.error(error instanceof Error ? error.message : "Ingestion failed.")
  await prisma.$disconnect()
  process.exit(1)
}
