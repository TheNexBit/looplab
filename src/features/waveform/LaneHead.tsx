import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Head of a time lane, in the column left of it (as the track heads of a DAW): what the lane
 * is, and its own keys. `width` is the class of the column, the same for every lane.
 */
export function LaneHead({
  width,
  icon,
  name,
  children,
}: {
  width: string;
  icon: ReactNode;
  name: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex shrink-0 items-center gap-1 overflow-hidden rounded-control bg-well px-1.5 text-fg-muted",
        width,
      )}
    >
      {icon}
      <span
        title={name}
        className="min-w-0 flex-1 truncate text-[10px] font-semibold tracking-[0.06em] uppercase"
      >
        {name}
      </span>
      {children}
    </div>
  );
}
