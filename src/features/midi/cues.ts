import { commands, type MidiCue_Deserialize as MidiCue } from "@/lib/bindings";
import { findSound, type MidiDestination, soundMessages, useMidiOutStore } from "@/stores/midiOut";
import { usePlayerStore } from "@/stores/player";
import { type SoundChangeData, useSoundChangesStore } from "@/stores/soundChanges";

/**
 * The destinations the song uses: those with at least one change in it. Only these get a row
 * of the lane, however many plug-ins are set up.
 */
export const usedDestinations = (destinations: MidiDestination[], all: SoundChangeData[]) =>
  destinations.filter((d) => all.some((change) => change.destination === d.id));

/** Whether the lane is shown: some destination has sounds to put on the song, or it has some. */
export const laneShown = (destinations: MidiDestination[], all: SoundChangeData[]) =>
  destinations.some((d) => d.sounds.length > 0) || usedDestinations(destinations, all).length > 0;

/**
 * The song's sound changes as the follower in Rust sends them: each resolved to its port and
 * messages. A change whose destination or sound is gone, or with no port yet, is left out.
 * The lead is real time: at another speed it covers more (or less) of the track.
 */
export function cuesOf(
  changes: SoundChangeData[],
  destinations: MidiDestination[],
  speed: number,
): MidiCue[] {
  return changes.flatMap((change) => {
    const destination = destinations.find((d) => d.id === change.destination);
    const sound = destination && findSound(destination, change.sound);
    if (!destination || !sound || destination.port === "") return [];
    return [
      {
        at: change.time - (destination.lead / 1000) * speed,
        destination: destination.id,
        port: destination.port,
        messages: soundMessages(destination, sound),
      },
    ];
  });
}

/** What a destination is on at a place of the song, for the stage. */
export interface SoundNow {
  destination: string;
  name: string;
  /** The sound it is on (none before its first change), with its colour */
  sound: { name: string; color: number } | null;
  /** The next change, and the seconds of real time to it at the speed played */
  next: { name: string; left: number } | null;
}

/**
 * For each destination with changes in the song: the sound valid at `position` and the next
 * change (`changes` are in order of time). Changes whose sound is gone are skipped.
 */
export function soundsAt(
  changes: SoundChangeData[],
  destinations: MidiDestination[],
  position: number,
  speed: number,
): SoundNow[] {
  return destinations.flatMap((destination) => {
    const own = changes.flatMap((change) => {
      const sound = findSound(destination, change.sound);
      return change.destination === destination.id && sound ? [{ time: change.time, sound }] : [];
    });
    if (own.length === 0) return [];
    const current = own.findLast((change) => change.time <= position);
    const next = own.find((change) => change.time > position);
    return [
      {
        destination: destination.id,
        name: destination.name,
        sound: current ? { name: current.sound.name, color: current.sound.color } : null,
        next: next
          ? { name: next.sound.name, left: Math.ceil((next.time - position) / speed) }
          : null,
      },
    ];
  });
}

/**
 * Hands the open song's sound changes to the follower whenever they, the destinations or the
 * speed change. Started once by the app shell; returns the function that stops it.
 */
export function syncMidiCues(): () => void {
  let sent = "";
  const send = () => {
    const cues = cuesOf(
      useSoundChangesStore.getState().changes,
      useMidiOutStore.getState().destinations,
      usePlayerStore.getState().speed,
    );
    const key = JSON.stringify(cues);
    if (key === sent) return;
    sent = key;
    void commands.setMidiCues(cues);
  };
  send();
  const stops = [
    useSoundChangesStore.subscribe(send),
    useMidiOutStore.subscribe((state, previous) => {
      if (state.destinations !== previous.destinations) send();
    }),
    usePlayerStore.subscribe((state, previous) => {
      if (state.speed !== previous.speed) send();
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
