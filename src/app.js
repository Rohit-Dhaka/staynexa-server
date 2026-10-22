import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import routes from "./routes/index.js";
import { apiLimiter } from "./middlewares/rateLimit.middleware.js";
import { notFound, errorHandler } from "./middlewares/error.middleware.js";

import { razorpayWebhook } from "../src/modules/restaurant/payments/restaurantPayments.controller.js";

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: env.clientUrl,
    credentials: true,
  })
);

if (env.nodeEnv === "development") {
  app.use(morgan("dev"));
}
app.post(
  "/api/restaurant-payments/razorpay/webhook",
  express.raw({ type: "application/json" }),
  razorpayWebhook
);
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());


app.use("/api", apiLimiter, routes);

app.use(notFound);
app.use(errorHandler);

export default app;