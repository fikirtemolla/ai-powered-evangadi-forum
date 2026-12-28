import { fileURLToPath } from "node:url";
import express from "express";
import { db } from "./db/config.js";
import { mainRouter } from "./src/api/routes.js";
import { errorHandler } from "./src/middleware/error-handler.js";
import { parseTrustProxy } from "./src/utils/trust-proxy.js";
import {
  createCorsMiddleware,
  hasNoApprovedOrigin,
} from "./src/utils/cors-origins.js";
import {
  AVATAR_PUBLIC_PATH,
  avatarStatic,
} from "./src/api/profile/avatar.upload.config.js";

const app = express();
const port = process.env.PORT || 3777;

// Off unless TRUST_PROXY says the app sits behind a proxy (see trust-proxy.js);
// the public auth rate limits count requests per `req.ip`.
const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
if (trustProxy !== false) app.set("trust proxy", trustProxy);

// Middleware
// Only the approved frontend origin(s) may call the API from a browser (see
// cors-origins.js: CORS_ALLOWED_ORIGINS / FRONTEND_URL). Local development
// addresses are allowed unless NODE_ENV is "production".
if (hasNoApprovedOrigin()) {
  console.warn(
    "No frontend origin is approved for CORS: set CORS_ALLOWED_ORIGINS (or FRONTEND_URL). " +
      "Browsers will not be able to call this API.",
  );
}
app.use(createCorsMiddleware());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date() });
});

app.use("/api", (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
}, mainRouter);

// Profile pictures are public. Nothing else under uploads/ is served: RAG PDFs
// are private and only reachable through the authenticated API.
app.use(AVATAR_PUBLIC_PATH, avatarStatic());
// Serve the React frontend in production
if (process.env.NODE_ENV === "production") {
  const frontendDist = fileURLToPath(
    new URL("../frontend/dist/", import.meta.url),
  );

  const frontendIndex = fileURLToPath(
    new URL("../frontend/dist/index.html", import.meta.url),
  );

  app.use(express.static(frontendDist));

  app.get(/^(?!\/(?:api|uploads|assets|health)(?:\/|$)).*/i, (req, res, next) => {
    if (!req.accepts("html")) return next();
    res.sendFile(frontendIndex);
  });
}
app.use(errorHandler);

// Start server
const startServer = async () => {
  try {
    // Test database connection
    const connection = await db.getConnection();

    console.log("Database connection established successfully.");
    connection.release();

    app.listen(port, "0.0.0.0", (err) => {
      if (err) {
        console.error("Failed to start the server:", err.message);
        process.exit(1);
      }
      console.log(`Server running on port http://localhost:${port}`);
    });
  } catch (error) {
    console.error(
      "Failed to connect to the database. Server not started.",
      error.message,
    );
    process.exit(1);
  }
};

startServer();
