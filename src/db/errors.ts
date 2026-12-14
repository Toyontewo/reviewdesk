/**
 * Drizzle wraps driver errors (DrizzleQueryError with the PostgresError as `cause`).
 * These helpers dig out the Postgres code/message so actions can map them to user copy.
 */
type PgLike = { code?: string; message?: string; cause?: unknown };

function pgError(e: unknown): PgLike | undefined {
  let cur: unknown = e;
  for (let i = 0; i < 3 && cur && typeof cur === "object"; i++) {
    const c = cur as PgLike;
    if (typeof c.code === "string") return c;
    cur = c.cause;
  }
  return undefined;
}

/** Message of a `RAISE EXCEPTION 'some_code'` from our SQL functions. */
export function raisedCode(e: unknown): string | undefined {
  const err = pgError(e);
  return err?.code === "P0001" ? err.message : undefined;
}

export const isRlsViolation = (e: unknown) => pgError(e)?.code === "42501";
export const isUniqueViolation = (e: unknown) => pgError(e)?.code === "23505";
