import type { Express } from "express"
import { config } from "../../config.js"
import { ingestDocumentation } from "../../ingestion/index-docs.js"
import { asyncRoute } from "../async-route.js"
import { errorBody, HttpError } from "../errors.js"

export function registerAdmin(app: Express) {
  app.post(
    "/api/v1/admin/ingest",
    asyncRoute(async (req, res) => {
      if (!config.ingestToken) {
        res.status(404).json(errorBody("not_found", "Not found."))
        return
      }
      const header = req.header("authorization") ?? ""
      if (header !== `Bearer ${config.ingestToken}`) {
        throw new HttpError(401, "unauthorized", "Ingestion requires a valid token.")
      }
      const result = await ingestDocumentation()
      res.json(result)
    }),
  )
}
