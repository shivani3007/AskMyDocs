import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { privateResponse } from "../../middleware/privateResponse";
import { validate } from "../../middleware/validate";
import {
  loginController,
  logoutController,
  meController,
  signupController,
} from "./auth.controller";
import { loginSchema, signupSchema } from "./auth.schema";

export const authRouter = Router();

authRouter.use(privateResponse);
authRouter.post("/signup", validate(signupSchema), signupController);
authRouter.post("/login", validate(loginSchema), loginController);
authRouter.get("/me", requireAuth, meController);
authRouter.post("/logout", logoutController);
