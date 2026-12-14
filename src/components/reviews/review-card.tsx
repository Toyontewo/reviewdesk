import { Mail, MessageSquareText, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/forms/confirm-submit";
import type { MemberRole } from "@/db/schema";
import { deleteNote } from "@/server/actions/reviews";
import type { ReviewListItem } from "@/server/queries/reviews";
import { AddNoteForm } from "./add-note-form";
import { ReviewStatusSelect } from "./review-status-select";
import { Stars } from "./stars";

const dateFmt = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const dateTimeFmt = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export function ReviewCard({
  review,
  workspaceId,
  role,
}: {
  review: ReviewListItem;
  workspaceId: string;
  role: MemberRole;
}) {
  const noteCount = review.notes.length;

  return (
    <Card>
      <CardContent className="grid gap-3">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <Stars rating={review.rating} />
              <Badge variant="outline">{review.businessName}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              <time dateTime={review.createdAt.toISOString()}>{dateFmt.format(review.createdAt)}</time>
              {review.customerName && <> · {review.customerName}</>}
              {review.customerEmail && (
                <>
                  {" · "}
                  <a href={`mailto:${review.customerEmail}`} className="inline-flex items-center gap-1 underline-offset-4 hover:underline">
                    <Mail className="size-3" aria-hidden />
                    {review.customerEmail}
                  </a>
                </>
              )}
            </p>
          </div>
          <ReviewStatusSelect workspaceId={workspaceId} reviewId={review.id} status={review.status} />
        </div>

        {review.comment ? (
          <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{review.comment}</p>
        ) : (
          <p className="text-sm text-muted-foreground italic">No comment, rating only.</p>
        )}

        <details className="group rounded-lg border bg-muted/30 open:bg-transparent">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs font-medium text-muted-foreground select-none hover:text-foreground [&::-webkit-details-marker]:hidden">
            <MessageSquareText className="size-3.5" aria-hidden />
            {noteCount === 0 ? "Add internal note" : `${noteCount} internal ${noteCount === 1 ? "note" : "notes"}`}
          </summary>
          <div className="grid gap-3 border-t px-3 py-3">
            {noteCount > 0 && (
              <ul className="grid gap-2">
                {review.notes.map((note) => (
                  <li key={note.id} className="grid gap-0.5 rounded-md bg-muted/50 px-3 py-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        <span className="font-medium text-foreground">
                          {note.isMine ? "You" : (note.authorName ?? note.authorEmail)}
                        </span>
                        {" · "}
                        <time dateTime={note.createdAt.toISOString()}>{dateTimeFmt.format(note.createdAt)} UTC</time>
                      </span>
                      {(note.isMine || role === "owner") && (
                        <form action={deleteNote}>
                          <input type="hidden" name="noteId" value={note.id} />
                          <ConfirmSubmit variant="ghost" size="icon-xs" aria-label="Delete note" message="Delete this note?">
                            <Trash2 aria-hidden />
                          </ConfirmSubmit>
                        </form>
                      )}
                    </div>
                    <p className="text-sm break-words whitespace-pre-wrap">{note.body}</p>
                  </li>
                ))}
              </ul>
            )}
            <AddNoteForm workspaceId={workspaceId} reviewId={review.id} />
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
