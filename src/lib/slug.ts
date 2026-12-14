/**
 * "Joe's Café & Bar" -> "joes-cafe-bar". Max 40 chars, never empty.
 * Must match the DB check in private.create_workspace: ^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$
 */
export function slugify(input: string, fallback = "workspace") {
  const slug = input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip accents
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return slug || fallback;
}
