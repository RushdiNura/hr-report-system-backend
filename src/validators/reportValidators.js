import { z } from "zod";

// multer/multipart form data arrives as strings for every field, including
// numbers, arrays, and dates — so this schema both validates AND coerces
// those fields into their real types, rather than trusting whatever shape
// the client happened to send.

const jsonArray = (label) =>
  z.string().transform((val, ctx) => {
    try {
      const parsed = JSON.parse(val);
      if (!Array.isArray(parsed)) throw new Error("not an array");
      return parsed;
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${label} must be a valid list.` });
      return z.NEVER;
    }
  });

const serviceEntrySchema = z.object({
  sector: z.string().optional().default(""),
  service: z.string().optional().default(""),
  resource: z.string().optional().default(""),
  peopleServed: z.union([z.string(), z.number()]).optional().default(""),
  employee: z.string().optional().default(""),
  date: z.string().optional().default(""),
  remark: z.string().optional().default(""),
});

export const createReportSchema = z.object({
  coordinatorName: z.string().trim().min(1, "Coordinator name is required.").max(200),
  coordinatorDate: z.string().trim().min(1, "Coordinator date is required."),
  signature: z
    .string()
    .startsWith("data:image", "Signature must be a captured signature image.")
    .min(1, "Signature is required."),
  services: jsonArray("Services").pipe(z.array(serviceEntrySchema)).optional().default([]),
  extractedTotal: z
    .union([z.string(), z.number()])
    .optional()
    .transform((val) => (val === undefined || val === "" ? undefined : Number(val)))
    .refine((val) => val === undefined || (!Number.isNaN(val) && val >= 0), {
      message: "Extracted total must be a non-negative number.",
    }),
  extractedPeopleCounts: z
    .string()
    .optional()
    .transform((val, ctx) => {
      if (val === undefined || val === "") return [];
      try {
        const parsed = JSON.parse(val);
        if (!Array.isArray(parsed) || !parsed.every((n) => typeof n === "number")) {
          throw new Error("invalid");
        }
        return parsed;
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Extracted people counts must be a list of numbers.",
        });
        return z.NEVER;
      }
    }),
});
