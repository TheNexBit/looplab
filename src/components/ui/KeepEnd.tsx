import type { ReactNode } from "react";

/** Longest ending kept whole: a number, a take, a file's extension ("Lick 04", "03.mp4"). */
const TAIL_MAX = 12;
/** Shortest start worth splitting off: always wider than the few letters the head keeps. */
const HEAD_MIN = 6;

/** `text` split where it is cut: the ending stays whole, the start gives way. */
export function splitEnd(text: string): [string, string] {
  const space = text.lastIndexOf(" ");
  const cut =
    space > 0 && text.length - space <= TAIL_MAX ? space : Math.max(0, text.length - TAIL_MAX / 2);
  // A start too short to give way ("lezione", "A 04") is not split: it would leave a gap
  return cut < HEAD_MIN ? [text, ""] : [text.slice(0, cut), text.slice(cut)];
}

/**
 * A name cut in the middle when it does not fit, as DAWs do ("Ambient Pop Li… 04"): the ending
 * that tells similar names apart (a number, an extension) always shows. `show` draws each part
 * (search highlights).
 */
export function KeepEnd({
  text,
  className,
  show = (part) => part,
}: {
  text: string;
  className?: string;
  show?: (part: string) => ReactNode;
}) {
  const [head, tail] = splitEnd(text);
  return (
    <span className={`flex min-w-0 ${className ?? ""}`}>
      {/* A few letters of the start always show, so the name never reads as a bare number */}
      <span className="min-w-[3ch] truncate">{show(head)}</span>
      <span className="shrink-0 whitespace-pre">{show(tail)}</span>
    </span>
  );
}
