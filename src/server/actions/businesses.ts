"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { isUniqueViolation, raisedCode } from "@/db/errors";
import { withRls } from "@/db/rls";
import { businesses } from "@/db/schema";
import { fieldErrorsFrom, type ActionState } from "@/lib/action-state";
import { slugify } from "@/lib/slug";
import { createBusinessSchema, deleteBusinessSchema } from "@/lib/validation/reviews";
import { businessTag } from "@/server/queries/businesses";

const BUSINESSES_PATH = "/w/[workspace]/businesses";

function randomSuffix() {
  return Math.random().toString(36).slice(2, 6);
}

export async function createBusiness(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = createBusinessSchema.safeParse(Object.fromEntries(formData));
  const values = { name: String(formData.get("name") ?? "") };
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error), values };
  const { workspaceId, name } = parsed.data;

  const base = slugify(name, "business");
  // Slugs are global (public URLs). Try the clean one, then add a short suffix on collision.
  for (const slug of [base, `${base}-${randomSuffix()}`, `${base}-${randomSuffix()}`]) {
    try {
      await withRls((tx) => tx.insert(businesses).values({ workspaceId, name, slug }));
      revalidatePath(BUSINESSES_PATH, "page");
      return { success: `${name} added.` };
    } catch (e) {
      unstable_rethrow(e);
      if (isUniqueViolation(e)) continue;
      if (raisedCode(e) === "business_limit") {
        return { error: "The Free plan includes 1 business. Upgrade to Pro to add more.", values };
      }
      return { error: "Could not add the business. Try again.", values };
    }
  }
  return { error: "Could not find a free link for that name. Try a slightly different name.", values };
}

/** Owner only (RLS). Deleting a business also deletes its reviews (FK cascade). */
export async function deleteBusiness(formData: FormData) {
  const parsed = deleteBusinessSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;

  const deleted = await withRls((tx) =>
    tx
      .delete(businesses)
      .where(and(eq(businesses.id, parsed.data.businessId), eq(businesses.workspaceId, parsed.data.workspaceId)))
      .returning({ slug: businesses.slug }),
  );

  for (const { slug } of deleted) updateTag(businessTag(slug));
  revalidatePath(BUSINESSES_PATH, "page");
}
