import { Router } from "express";
import * as authController from "./auth.controller.js";
import {
  guestSignupSchema,
  loginSchema,
  changePasswordSchema,
} from "./auth.validator.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { protect } from "../../middlewares/auth.middleware.js";
import { authLimiter } from "../../middlewares/rateLimit.middleware.js";

const router = Router();

router.post(
  "/guest/signup",
  authLimiter,
  validate(guestSignupSchema),
  authController.guestSignup
);

// router.post("/login", authLimiter, validate(loginSchema), authController.login);
router.post("/login",  validate(loginSchema), authController.login);

router.post("/refresh", authController.refresh);

router.post("/logout", authController.logout);

router.patch(
  "/change-password",
  protect,
  validate(changePasswordSchema),
  authController.changePassword
);

router.get("/me", protect, authController.getMe);

export default router;