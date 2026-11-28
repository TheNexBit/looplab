import { create } from "zustand";
import { t } from "@/i18n";
import {
  type AppError,
  commands,
  events,
  type MidiMessage_Deserialize as MidiMessage,
  type MidiTrigger,
} from "@/lib/bindings";
import { readStored, writeStored } from "@/lib/storage";
import { clamp } from "@/lib/time";
import { SECTION_COLORS } from "./markers";

/** A controller set along with a sound (a switch of the plug-in, a level…). */
export interface SoundControl {
  controller: number;
  value: number;
}

/**
 * A sound of a destination, by the name the player gives it ("Crunch"): the program that calls
 * it up, and any controllers that go with it. Songs refer to it by `id`.
 */
export interface MidiSound {
  id: string;
  name: string;
  /** Index in the sections' palette */
  color: number;
  /** 0..127 as sent (shown from 1, as on pedals) */
  program: number;
  /** 0..16383, or null when the device has no banks */
  bank: number | null;
  controls: SoundControl[];
}

/**
 * Where Looplab sends MIDI: a plug-in or a device, by the name the user gave it. Songs refer
 * to it by `id`, so another cable or port only needs changing here, never in the songs.
 */
export interface MidiDestination {
  id: string;
  name: string;
  /** Name of the output port, "" until one is chosen */
  port: string;
  /** 1..16, as written on devices */
  channel: number;
  /** Milliseconds its sounds are sent ahead of their place (a plug-in slow to load a preset) */
  lead: number;
  /**
   * The number its first program is shown with: 0 or 1, as the plug-in or device counts them
   * ("PC #0" or "1"). Only what is shown: the program sent is the same.
   */
  firstProgram: number;
  sounds: MidiSound[];
}

export const MIDI_CHANNEL = { min: 1, max: 16, step: 1, default: 1 } as const;
export const MIDI_LEAD = { min: 0, max: 500, step: 10, default: 0 } as const;
/** From 0 unless chosen otherwise: the number MIDI itself sends (0..127). */
export const MIDI_FIRST_PROGRAM = { min: 0, max: 1, step: 1, default: 0 } as const;
/** A program, a controller or its value, as sent (programs are shown from `firstProgram`). */
export const MIDI_DATA = { min: 0, max: 127, step: 1 } as const;
export const MIDI_BANK = { min: 0, max: 16_383, step: 1 } as const;

const KEY = "looplab.midiOut";

const whole = (value: unknown, range: { min: number; max: number }, fallback: number) => {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? clamp(number, range.min, range.max) : fallback;
};

function soundOf(item: Partial<MidiSound> | null): MidiSound[] {
  if (!item || typeof item.id !== "string" || typeof item.name !== "string") return [];
  return [
    {
      id: item.id,
      name: item.name,
      color: whole(item.color, { min: 0, max: SECTION_COLORS - 1 }, 0),
      program: whole(item.program, MIDI_DATA, 0),
      bank: item.bank === null || item.bank === undefined ? null : whole(item.bank, MIDI_BANK, 0),
      controls: (Array.isArray(item.controls) ? item.controls : []).map((control) => ({
        controller: whole(control?.controller, MIDI_DATA, 0),
        value: whole(control?.value, MIDI_DATA, 0),
      })),
    },
  ];
}

/** Destinations as stored, with anything damaged left out. */
function load(): MidiDestination[] {
  const stored = readStored(KEY);
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((item: Partial<MidiDestination> | null) =>
    item && typeof item.id === "string" && typeof item.name === "string"
      ? [
          {
            id: item.id,
            name: item.name,
            port: typeof item.port === "string" ? item.port : "",
            channel: whole(item.channel, MIDI_CHANNEL, MIDI_CHANNEL.default),
            lead: whole(item.lead, MIDI_LEAD, MIDI_LEAD.default),
            firstProgram: whole(item.firstProgram, MIDI_FIRST_PROGRAM, MIDI_FIRST_PROGRAM.default),
            sounds: (Array.isArray(item.sounds) ? item.sounds : []).flatMap(soundOf),
          },
        ]
      : [],
  );
}

/** The sound being taught from a pedal or controller ("Learn"). */
interface Learning {
  destination: string;
  sound: string;
}

interface MidiOutState {
  destinations: MidiDestination[];
  /** Output ports connected now */
  ports: string[];
  learning: Learning | null;
  /** The last sound change sent to each destination while playing (`n` grows at each one) */
  sent: Record<string, { n: number; ok: boolean }>;
  setPorts: (ports: string[]) => void;
  /** A new destination, on the first connected port no other one uses. */
  add: () => void;
  change: (id: string, patch: Partial<Omit<MidiDestination, "id" | "sounds">>) => void;
  remove: (id: string) => void;
  /** A new sound on the program after the destination's last one; returns its id. */
  addSound: (destination: string) => string | null;
  changeSound: (destination: string, sound: string, patch: Partial<Omit<MidiSound, "id">>) => void;
  /** A copy of a sound right after it, to start a similar one from. */
  duplicateSound: (destination: string, sound: string) => void;
  removeSound: (destination: string, sound: string) => void;
  /** Starts (or with null stops) waiting for a pedal to teach a sound. */
  learn: (learning: Learning | null) => void;
  /**
   * A message from a pedal or controller while learning: a program change becomes the sound's
   * program, a controller is added to it (or its value updated). True when it was taken.
   */
  learned: (trigger: MidiTrigger) => boolean;
}

/**
 * MIDI destinations and their sounds (kept on this PC, with the library), and the ports
 * connected now.
 */
export const useMidiOutStore = create<MidiOutState>((set, get) => {
  /** Keeps the destinations; `also` is the rest of the state that changes with them. */
  const save = (destinations: MidiDestination[], also?: Partial<MidiOutState>) => {
    set({ ...also, destinations });
    writeStored(KEY, destinations);
  };
  const editSounds = (
    id: string,
    edit: (sounds: MidiSound[]) => MidiSound[],
    also?: Partial<MidiOutState>,
  ) =>
    save(
      get().destinations.map((d) => (d.id === id ? { ...d, sounds: edit(d.sounds) } : d)),
      also,
    );

  return {
    destinations: load(),
    ports: [],
    learning: null,
    sent: {},
    setPorts: (ports) => set({ ports }),
    add: () => {
      const { destinations, ports } = get();
      const taken = new Set(destinations.map((d) => d.port));
      save([
        ...destinations,
        {
          id: crypto.randomUUID(),
          name: t.midi.newName(destinations.length + 1),
          port: ports.find((port) => !taken.has(port)) ?? ports[0] ?? "",
          channel: MIDI_CHANNEL.default,
          lead: MIDI_LEAD.default,
          firstProgram: MIDI_FIRST_PROGRAM.default,
          sounds: [],
        },
      ]);
    },
    change: (id, patch) =>
      save(get().destinations.map((d) => (d.id === id ? { ...d, ...patch } : d))),
    remove: (id) => {
      const { destinations, learning, sent } = get();
      save(
        destinations.filter((d) => d.id !== id),
        {
          sent: Object.fromEntries(Object.entries(sent).filter(([key]) => key !== id)),
          ...(learning?.destination === id && { learning: null }),
        },
      );
    },
    addSound: (destination) => {
      const target = get().destinations.find((d) => d.id === destination);
      if (!target) return null;
      const id = crypto.randomUUID();
      const last = target.sounds.at(-1);
      editSounds(destination, (sounds) => [
        ...sounds,
        {
          id,
          name: t.midi.newSound(sounds.length + 1),
          color: sounds.length % SECTION_COLORS,
          program: last ? Math.min(last.program + 1, MIDI_DATA.max) : 0,
          bank: last?.bank ?? null,
          controls: [],
        },
      ]);
      return id;
    },
    changeSound: (destination, sound, patch) =>
      editSounds(destination, (sounds) =>
        sounds.map((s) => (s.id === sound ? { ...s, ...patch } : s)),
      ),
    duplicateSound: (destination, sound) =>
      editSounds(destination, (sounds) =>
        sounds.flatMap((s) =>
          s.id === sound
            ? [s, { ...s, id: crypto.randomUUID(), name: t.midi.copyName(s.name) }]
            : [s],
        ),
      ),
    removeSound: (destination, sound) =>
      editSounds(
        destination,
        (sounds) => sounds.filter((s) => s.id !== sound),
        get().learning?.sound === sound ? { learning: null } : undefined,
      ),
    learn: (learning) => set({ learning }),
    learned: (trigger) => {
      const { learning, destinations } = get();
      if (!learning || trigger.kind === "note") return false;
      const sound = destinations
        .find((d) => d.id === learning.destination)
        ?.sounds.find((s) => s.id === learning.sound);
      if (!sound) return false;
      if (trigger.kind === "program") {
        get().changeSound(learning.destination, learning.sound, { program: trigger.number });
      } else {
        const control = { controller: trigger.number, value: trigger.value };
        const known = sound.controls.some((c) => c.controller === control.controller);
        get().changeSound(learning.destination, learning.sound, {
          controls: known
            ? sound.controls.map((c) => (c.controller === control.controller ? control : c))
            : [...sound.controls, control],
        });
      }
      set({ learning: null });
      return true;
    },
  };
});

/** The sound of a destination with this id, if it still has it. */
export const findSound = (destination: MidiDestination, id: string) =>
  destination.sounds.find((s) => s.id === id);

/** The messages that call a sound up on its destination: bank and program, then its controllers. */
export function soundMessages(destination: MidiDestination, sound: MidiSound): MidiMessage[] {
  const { channel } = destination;
  return [
    { kind: "program", channel, program: sound.program, bank: sound.bank },
    ...sound.controls.map(
      (control): MidiMessage => ({
        kind: "cc",
        channel,
        controller: control.controller,
        value: control.value,
      }),
    ),
  ];
}

/** Sends a sound to its destination now; the error, or null when it left. */
export async function sendSound(
  destination: MidiDestination,
  sound: MidiSound,
): Promise<AppError | null> {
  const result = await commands.sendMidi(destination.port, soundMessages(destination, sound));
  return result.status === "error" ? result.error : null;
}

/**
 * Keeps the connected output ports and the lamps of what is sent current. Started once by the
 * app shell.
 */
export function startMidiOutputs(): () => void {
  const { setPorts } = useMidiOutStore.getState();
  void commands.midiOutputs().then(setPorts);
  const listening = events.midiOutputs.listen(({ payload }) => setPorts(payload.ports));
  const sending = events.midiCueSent.listen(({ payload }) => {
    const { sent } = useMidiOutStore.getState();
    const n = (sent[payload.destination]?.n ?? 0) + 1;
    useMidiOutStore.setState({ sent: { ...sent, [payload.destination]: { n, ok: payload.ok } } });
  });
  return () => {
    void listening.then((stop) => stop());
    void sending.then((stop) => stop());
  };
}
