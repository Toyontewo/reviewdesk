import { NextResponse, type NextRequest } from "next/server";
import { listMyWorkspaces } from "@/server/queries/workspaces";

/**
 * Post-login entry point: send the user to their first workspace, or to onboarding.
 * A Route Handler (not a page) so it's a plain server-side 307 with nothing to stream.
 */
export async function GET(request: NextRequest) {
  const mine = await listMyWorkspaces();
  const destination = mine.length > 0 ? `/w/${mine[0].slug}/reviews` : "/onboarding";
  return NextResponse.redirect(new URL(destination, request.url));
}
