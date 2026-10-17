import { z } from "zod";

export const checkOutSchema = z.object({
  settleDue: z.boolean().optional(),
});