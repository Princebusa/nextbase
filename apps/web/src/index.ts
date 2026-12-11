import { serve } from "bun";
import index from "./index.html";

const port = Number(process.env.WEB_PORT ?? 3000);
const apiUrl = process.env.PUBLIC_API_URL ?? "http://localhost:4000";

const server = serve({
  port,
  routes: {
    "/api-public-config": () => Response.json({ apiUrl }),

    "/*": index,
  },

  development: process.env.NODE_ENV !== "production" && {
    // Enable browser hot reloading in development
    hmr: true,

    // Echo console logs from the browser to the server
    console: true,
  },
});

console.log(`🚀 Server running at ${server.url}`);
