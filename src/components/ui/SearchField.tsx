import { Search } from "lucide-react";
import { cn } from "@/lib/cn";

/** The search field of a list: what is typed narrows the list down. `className` gives its width. */
export function SearchField({
  value,
  onChange,
  label,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Placeholder and accessible name */
  label: string;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "well flex h-7 items-center gap-1.5 rounded-control px-2 text-fg-subtle focus-within:text-fg",
        className,
      )}
    >
      <Search className="size-3.5 shrink-0" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={label}
        aria-label={label}
        className="min-w-0 flex-1 bg-transparent text-xs text-fg outline-none placeholder:text-fg-subtle"
      />
    </label>
  );
}
