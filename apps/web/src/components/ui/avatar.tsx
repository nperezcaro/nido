// Member initials on their fixed colour (person-1 lake blue, person-2 marigold). Initials always show.
import type { JSX } from "react";
import { cn } from "../../lib/cn.ts";

const SIZES = { xs: "size-5 text-[10px]", sm: "size-7 text-xs", md: "size-8 text-sm" } as const;

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "?";
  const last = parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}

export function Avatar({
  name,
  person,
  size = "md",
  className,
}: {
  name: string;
  person: 1 | 2;
  size?: keyof typeof SIZES;
  className?: string;
}): JSX.Element {
  return (
    <span
      role="img"
      aria-label={name}
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-full font-semibold leading-none",
        person === 1 ? "bg-person-1 text-person-1-foreground" : "bg-person-2 text-person-2-foreground",
        SIZES[size],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
