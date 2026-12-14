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

// --- Dashboard ----------------------------------------------------------------------------

export const REVIEW_STATUSES = ["new", "replied", "flagged"] as const;
export const REVIEWS_PAGE_SIZE = 20;

/**
 * Dashboard filters from the URL. Lenient on purpose: a hand-edited or stale link drops the
 * bad param (via .catch) instead of erroring, so a filter URL can never break the page.
 */
export const reviewFiltersSchema = z.object({
  status: z.enum(REVIEW_STATUSES).optional().catch(undefined),
  rating: z.coerce.number().int().min(1).max(5).optional().catch(undefined),
  business: z.uuid().optional().catch(undefined),
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
});
export type ReviewFilters = z.infer<typeof reviewFiltersSchema>;

/** Next's searchParams values can be string | string[]; keep the first, drop empty strings. */
export function parseReviewFilters(params: Record<string, string | string[] | undefined>): ReviewFilters {
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    const value = Array.isArray(v) ? v[0] : v;
    if (value) flat[k] = value;
  }
  return reviewFiltersSchema.parse(flat);
}

export const setReviewStatusSchema = z.object({
  workspaceId: z.uuid(),
  reviewId: z.uuid(),
  status: z.enum(REVIEW_STATUSES),
});

export const addNoteSchema = z.object({
  workspaceId: z.uuid(),
  reviewId: z.uuid(),
  body: z.string().trim().min(1, "Write something first").max(2000, "Keep notes under 2000 characters"),
});

export const deleteNoteSchema = z.object({ noteId: z.uuid() });
