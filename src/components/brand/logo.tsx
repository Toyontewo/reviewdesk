import Link from "next/link";
import { MessageSquareQuote } from "lucide-react";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 font-semibold tracking-tight">
      <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
        <MessageSquareQuote className="size-4" aria-hidden />
      </span>
      ReviewDesk
    </Link>
  );
}
