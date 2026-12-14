"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

const LABELS = ["", "Terrible", "Poor", "Okay", "Good", "Excellent"];

/**
 * Native radio inputs styled as stars: keyboard (arrow keys), screen readers and
 * no-JS form posts all work, because the browser does the heavy lifting.
 */
export function StarRatingInput({
  name,
  defaultValue,
  error,
}: {
  name: string;
  defaultValue?: number;
  error?: string;
}) {
  const [value, setValue] = useState(defaultValue ?? 0);
  const [hover, setHover] = useState(0);
  const shown = hover || value;

  return (
    <fieldset className="grid gap-2" aria-describedby={error ? `${name}-error` : undefined}>
      <legend className="mb-2 text-sm font-medium">How was your experience?</legend>
      <div className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer" onMouseEnter={() => setHover(n)}>
            <input
              type="radio"
              name={name}
              value={n}
              required
              defaultChecked={defaultValue === n}
              onChange={() => setValue(n)}
              className="peer sr-only"
            />
            <span className="sr-only">
              {n} {n === 1 ? "star" : "stars"}, {LABELS[n]}
            </span>
            <Star
              aria-hidden
              className={cn(
                "size-9 rounded-sm transition-colors peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50",
                n <= shown ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40",
              )}
            />
          </label>
        ))}
        <span className="ml-2 min-w-20 text-sm text-muted-foreground" aria-live="polite">
          {LABELS[shown]}
        </span>
      </div>
      {error && (
        <p id={`${name}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
