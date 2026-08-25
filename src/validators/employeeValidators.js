import { z } from "zod";

export const createEmployeeSchema = z.object({
  name: z.string().trim().min(1, "Employee name is required.").max(200),
});
