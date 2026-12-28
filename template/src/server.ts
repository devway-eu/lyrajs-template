import "reflect-metadata"

import { Config, cors, createServer, isAuthenticated, LyraConsole, SecurityConfig } from "@lyra-js/core"
import bcrypt from "bcrypt"
import * as dotenv from "dotenv"
import jwt from "jsonwebtoken"
import * as process from "node:process"

import { router } from "@router/index"

dotenv.config()

process.env.TZ = process.env.TZ || "Europe/Paris"

const params = new Config().get("parameters")
const securityConfig = new SecurityConfig().getConfig()
const { base_path } = new Config().get("router")

const port = process.env.PORT ? parseInt(process.env.PORT) : 3333
const app = createServer()

// Server settings
// Client IPs (req.ip, rate limits): the socket's address. Behind a proxy (nginx, a load balancer), trust it,
// or every client shares the proxy's address and rate limit:
// app.setSetting("trust proxy", 1)                  // one proxy hop, client IP from X-Forwarded-For
// app.setSetting("client ip header", "x-real-ip")   // if the proxy sets X-Real-IP instead
app.setSetting("trust proxy", false)
app.setSetting("request max size", securityConfig.limits.request_max_size || "10mb")
app.setSetting("ssr", {
  engine: "jsx", // Default template engine (support tsx and jsx files)
  templates: "./src/templates", // Path to templates directory
  options: {} // Engine-specific options (optional)
})

// Register third-party libraries for dependency injection
app.register(bcrypt, "bcrypt")
app.register(jwt, "jwt")

// CORS middleware: placed right before the built-in optionsHandler, so it answers preflights itself.
// origin takes a list (or a function) for several front-ends; exposedHeaders lets browser code read them on
// cross-origin answers (e.g. the wait on a 429)
app.use(
  cors({
    origin: [`${process.env.CLIENT_APP_URL}`],
    headers: "Content-Type, Authorization",
    methods: "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    credentials: true,
    exposedHeaders: ["Retry-After", "X-RateLimit-Limit", "X-RateLimit-Remaining", "X-RateLimit-Reset"]
  })
)

// Enable scheduler (optional) - uncomment to activate scheduled jobs
// Jobs are auto-discovered from src/jobs directory
// Only schedules with enabled: true will run
// app.enableScheduler({ timezone: "UTC" })

// Enable cache manager (Redis) - uncomment to activate caching
// Requires Redis configuration in config/redis.yaml
// app.useCacheManager()

app.serveStatic("/assets", {
  root: "public/assets"
})

app.use("/uploads", isAuthenticated)
app.serveStatic(base_path + "/uploads", {
  root: "uploads"
})

// Mount manual routes (static controllers registered via router files)
app.use(router)

// Controllers are auto-discovered and registered from src/controller directory
// Repositories and Services are auto-injected via DIContainer
app.listen(port, () => {
  LyraConsole.info(
    `${params.api_name} v${params.api_version}`,
    `Server running at ${params.api_host}:${params.api_port}`
  )
})
