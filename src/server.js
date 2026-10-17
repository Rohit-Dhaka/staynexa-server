import app from "./app.js";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";

const startServer = async () => {
  await connectDB();

  const server = app.listen(env.port, () => {
    console.log(`Server running in ${env.nodeEnv} mode on port ${env.port}`);
  });

  process.on("unhandledRejection", (err) => {
    console.error("Unhandled rejection:", err.message);
    server.close(() => process.exit(1));
  });

  process.on("SIGTERM", () => {
    server.close(() => process.exit(0));
  });
};

startServer();