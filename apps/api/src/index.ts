import { config } from "./config.js"
import { createApp } from "./http/app.js"

const app = createApp()

app.listen(config.port, () => {
  console.log(JSON.stringify({ msg: "api_listening", port: config.port }))
})
