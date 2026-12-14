import { z } from "zod";

/** Optional text input: trims, and treats "" as absent. */
const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .transform((v) => (v === "" ? undefined : v))
    .optional();

export const submitReviewSchema = z.object({
  businessSlug: z.string().min(1).max(60),
  rating: z.coerce
    .number({ error: "Choose a rating" })
    .int()
    .min(1, "Choose a rating")
    .max(5, "Choose a rating"),
  comment: optionalText(2000, "Your comment"),
  customerName: optionalText(80, "Name"),
  customerEmail: z
    .union([z.literal(""), z.email("Enter a valid email or leave it blank").trim().toLowerCase()])
    .transform((v) => (v === "" ? undefined : v))
    .optional(),
});

export const createBusinessSchema = z.object({
  workspaceId: z.uuid(),
  name: z.string().trim().min(1, "Give the business a name").max(80, "Keep it under 80 characters"),
});

export const deleteBusinessSchema = z.object({ workspaceId: z.uuid(), businessId: z.uuid() });
