import { config } from "./config.js"
import { createApp } from "./http/app.js"

const app = createApp()

app.listen(config.port, "0.0.0.0", () => {
  console.log(JSON.stringify({ msg: "api_listening", port: config.port }))
})
