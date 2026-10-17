import { z } from "zod";
import { INTERNAL_ROLES } from "../../constants/roles.js";

const passwordRule = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .regex(/[A-Z]/, "Password must contain an uppercase letter")
  .regex(/[a-z]/, "Password must contain a lowercase letter")
  .regex(/[0-9]/, "Password must contain a number");

export const createStaffSchema = z.object({
  name: z.string().trim().min(2, "Name is required"),
  email: z.string().trim().toLowerCase().email("Valid email is required"),
  phone: z.string().trim().min(10, "Valid phone number is required").optional(),
  password: passwordRule,
  role: z.enum(INTERNAL_ROLES, {
    errorMap: () => ({ message: "Role must be manager or staff" }),
  }),
});

export const updateStaffSchema = z
  .object({
    name: z.string().trim().min(2, "Name is required").optional(),
    phone: z.string().trim().min(10, "Valid phone number is required").optional(),
    role: z
      .enum(INTERNAL_ROLES, {
        errorMap: () => ({ message: "Role must be manager or staff" }),
      })
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field is required to update",
  });

export const resetPasswordSchema = z.object({
  newPassword: passwordRule,
});