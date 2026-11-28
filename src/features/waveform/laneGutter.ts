import { laneShown } from "@/features/midi/cues";
import { stemHeadWidth } from "@/features/stems/StemLanes";
import { useFileStemsStore } from "@/stores/fileStems";
import { useMidiOutStore } from "@/stores/midiOut";
import { useSoundChangesStore } from "@/stores/soundChanges";

/** Width of the heads of the sound-change rows, when no stem lane asks for more. */
const SOUND_HEAD = "w-28";

/**
 * Width class of the column of heads left of the time lanes (sections, sound changes, the
 * detailed view), or null when no lane has a head. Every lane leaves the same column, so
 * their times stay one above the other.
 */
export function useLaneGutter(): string | null {
  const lanes = useFileStemsStore((s) => s.lanes.length);
  const destinations = useMidiOutStore((s) => s.destinations);
  const rows = useSoundChangesStore((s) => laneShown(destinations, s.changes));
  if (lanes > 1) return stemHeadWidth(lanes);
  return rows ? SOUND_HEAD : null;
}
