import { Cable } from "lucide-react";
import { useRef, useState } from "react";
import { t } from "@/i18n";
import { samePath } from "@/lib/format";
import { formatLength } from "@/lib/time";
import { useAnimationFrame } from "@/lib/useAnimationFrame";
import { sectionColor } from "@/stores/markers";
import { useMidiOutStore } from "@/stores/midiOut";
import { currentPosition, usePlayerStore } from "@/stores/player";
import { useSoundChangesStore } from "@/stores/soundChanges";
import { type SoundNow, soundsAt } from "./cues";

/**
 * On stage: the sound each MIDI destination is on now, and its next change with the time to
 * it. Read from the sound changes of the song at `path`, only while that file is the open one.
 * Drawn again only when a sound or a second of the countdown changes.
 */
export function StageSounds({ path }: { path: string | null }) {
  const [rows, setRows] = useState<SoundNow[]>([]);
  const shown = useRef("[]");

  useAnimationFrame(() => {
    const player = usePlayerStore.getState();
    const next = samePath(player.track?.path, path)
      ? soundsAt(
          useSoundChangesStore.getState().changes,
          useMidiOutStore.getState().destinations,
          currentPosition(),
          player.speed,
        )
      : [];
    const key = JSON.stringify(next);
    if (key === shown.current) return;
    shown.current = key;
    setRows(next);
  });

  if (rows.length === 0) return null;
  return (
    <ul
      aria-label={t.midi.lane}
      className="flex shrink-0 flex-wrap gap-x-10 gap-y-1 text-[clamp(1.1rem,2vw,1.6rem)]"
    >
      {rows.map((row) => (
        <li key={row.destination} className="flex min-w-0 items-baseline gap-2.5">
          <Cable className="size-[0.8em] shrink-0 self-center text-fg-subtle" aria-hidden />
          {rows.length > 1 && <span className="truncate text-fg-subtle">{row.name}</span>}
          {row.sound && (
            <span className="font-semibold" style={{ color: sectionColor(row.sound.color) }}>
              {row.sound.name}
            </span>
          )}
          {row.next && (
            <span className="text-fg-subtle tabular">
              {t.midi.stageNext(row.next.name, formatLength(row.next.left))}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
