import {
  Cable,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Ellipsis,
  Plus,
  Radio,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { InlineName } from "@/components/ui/InlineName";
import { MenuChoice } from "@/components/ui/MenuChoice";
import { menuContent, menuItem, menuLabel, menuSeparator } from "@/components/ui/menu";
import { SearchField } from "@/components/ui/SearchField";
import { Stepper } from "@/components/ui/Stepper";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { SECTION_COLORS, sectionColor } from "@/stores/markers";
import {
  MIDI_BANK,
  MIDI_CHANNEL,
  MIDI_DATA,
  MIDI_FIRST_PROGRAM,
  MIDI_LEAD,
  type MidiDestination,
  type MidiSound,
  type SoundControl,
  sendSound,
  useMidiOutStore,
} from "@/stores/midiOut";
import { SettingGroup } from "./SettingLayout";

const m = t.midi;

/** How long "Sent" stays on the Test key. */
const SENT_MS = 1_200;
/** One step below bank 0 means "no bank". */
const NO_BANK = MIDI_BANK.min - 1;
/** From this many sounds a destination gets its search field and a second Add key at the end. */
const SEARCH_FROM = 8;
/** Columns of the table of sounds: colour, name, program, bank, controllers, learn, test, more. */
const SOUND_COLUMNS =
  "grid grid-cols-[0.875rem_minmax(0,1fr)_7.25rem_7.25rem_2.75rem_1.75rem_1.75rem_1.75rem] items-center gap-x-2";

const store = () => useMidiOutStore.getState();

/** A port as shown: its name, or the invitation to choose one. */
const portName = (port: string) => (port === "" ? m.choosePort : port);

/** A stepper with its name in front, as on a mixer strip (`title`: what it is for). */
function Named({ name, title, children }: { name: string; title?: string; children: ReactNode }) {
  return (
    <div title={title} className="flex items-center gap-1.5 text-xs text-fg-subtle">
      {name}
      {children}
    </div>
  );
}

/**
 * What to do, in order, to get sound changes on a song: the step to do now is lit, those
 * done are ticked.
 */
function Steps({ destinations }: { destinations: MidiDestination[] }) {
  const current = !destinations.some((d) => d.port !== "")
    ? 0
    : !destinations.some((d) => d.sounds.length > 0)
      ? 1
      : 2;
  return (
    <ol className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {m.steps.map((text, index) => (
        <li
          key={text}
          aria-current={index === current ? "step" : undefined}
          className={cn(
            "flex items-center gap-1.5",
            index === current ? "text-fg" : "text-fg-subtle",
          )}
        >
          <span
            className={cn(
              "flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
              index === current ? "bg-accent-soft text-accent" : "bg-well",
              index < current && "text-loop",
            )}
          >
            {index < current ? <Check className="size-3" aria-label={m.stepDone} /> : index + 1}
          </span>
          {text}
        </li>
      ))}
    </ol>
  );
}

/** The port of a destination: the connected ones to choose from, and its own if unplugged. */
function PortMenu({
  destination,
  ports,
  connected,
}: {
  destination: MidiDestination;
  ports: string[];
  /** Its port is among the connected ones */
  connected: boolean;
}) {
  const { port } = destination;
  const missing = port !== "" && !connected;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="hardware" title={m.portHint} className="min-w-0 max-w-56 justify-start">
          <Cable className="size-4 shrink-0" />
          <span className="truncate">{portName(port)}</span>
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={4} className={menuContent}>
          <DropdownMenu.Label className={menuLabel}>{m.port}</DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={port}
            onValueChange={(next) => store().change(destination.id, { port: next })}
          >
            {ports.map((name) => (
              <MenuChoice key={name} value={name}>
                {name}
              </MenuChoice>
            ))}
            {missing && (
              <MenuChoice value={port}>
                {port} <span className="opacity-70">· {m.notConnected}</span>
              </MenuChoice>
            )}
          </DropdownMenu.RadioGroup>
          {ports.length === 0 && !missing && (
            <p className="max-w-64 px-2.5 py-1.5 text-xs text-fg-subtle">{m.noPorts}</p>
          )}
          {/* A virtual port made while its program runs can pass nothing until it restarts */}
          <DropdownMenu.Separator className={menuSeparator} />
          <p className="max-w-64 px-2.5 py-1.5 text-xs text-fg-subtle">{m.newPortHint}</p>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/**
 * One sound on one row of the table: colour, name, program, bank, then its keys. Its
 * controllers open under it only when asked for (or while it learns), so a long list of
 * sounds stays short.
 */
function SoundRow({
  destination,
  sound,
  reveal,
}: {
  destination: MidiDestination;
  sound: MidiSound;
  /** Just added: brought into sight */
  reveal: boolean;
}) {
  const rowRef = useRef<HTMLLIElement>(null);
  const learning = useMidiOutStore((state) => state.learning?.sound === sound.id);
  const [controlsOpen, setControlsOpen] = useState(false);
  /** Its controllers are in sight: asked for, or it is learning */
  const controlsShown = controlsOpen || learning;
  /** What the last test did: "sent", or the message of what went wrong */
  const [outcome, setOutcome] = useState<string | null>(null);
  const change = (patch: Partial<Omit<MidiSound, "id">>) =>
    store().changeSound(destination.id, sound.id, patch);
  const setControl = (index: number, patch: Partial<SoundControl>) =>
    change({ controls: sound.controls.map((c, i) => (i === index ? { ...c, ...patch } : c)) });
  const addControl = () => {
    change({ controls: [...sound.controls, { controller: 0, value: 127 }] });
    setControlsOpen(true);
  };

  useEffect(() => {
    if (reveal) rowRef.current?.scrollIntoView({ block: "nearest" });
  }, [reveal]);

  const test = async () => {
    const error = await sendSound(destination, sound);
    setOutcome(error ? t.errors[error.kind] : "sent");
    if (!error) setTimeout(() => setOutcome((now) => (now === "sent" ? null : now)), SENT_MS);
  };

  return (
    <li ref={rowRef} className="py-1">
      <div className={SOUND_COLUMNS}>
        <button
          type="button"
          title={m.color}
          aria-label={m.color}
          onClick={() => change({ color: (sound.color + 1) % SECTION_COLORS })}
          className="size-3.5 shrink-0 rounded-full outline-none ring-offset-2 ring-offset-bg-from hover:ring-2 hover:ring-fg-subtle focus-visible:ring-2 focus-visible:ring-fg"
          style={{ background: sectionColor(sound.color) }}
        />
        <InlineName
          value={sound.name}
          label={m.renameSound}
          onRename={(name) => change({ name })}
          className="min-w-0 text-sm font-medium text-fg"
        />
        <Stepper
          label={m.program}
          value={sound.program + destination.firstProgram}
          min={MIDI_DATA.min + destination.firstProgram}
          max={MIDI_DATA.max + destination.firstProgram}
          step={MIDI_DATA.step}
          format={String}
          onChange={(program) => change({ program: program - destination.firstProgram })}
        />
        <Stepper
          label={m.bank}
          value={sound.bank ?? NO_BANK}
          min={NO_BANK}
          max={MIDI_BANK.max}
          step={MIDI_BANK.step}
          defaultValue={NO_BANK}
          format={(bank) => (bank === NO_BANK ? m.noBank : String(bank))}
          onChange={(bank) => change({ bank: bank === NO_BANK ? null : bank })}
        />
        {sound.controls.length === 0 ? (
          <Button
            size="icon"
            title={m.addControlHint}
            aria-label={m.addControlHint}
            onClick={addControl}
          >
            <Plus className="size-3.5" />
          </Button>
        ) : (
          <Button
            title={m.showControls}
            aria-expanded={controlsShown}
            className="gap-0.5 px-1"
            onClick={() => setControlsOpen(!controlsOpen)}
          >
            {controlsShown ? (
              <ChevronDown className="size-3.5" />
            ) : (
              <ChevronRight className="size-3.5" />
            )}
            {sound.controls.length}
          </Button>
        )}
        <Button
          variant="hardware"
          size="icon"
          led="amber"
          active={learning}
          title={m.learnHint}
          aria-label={m.learn}
          onClick={() =>
            store().learn(learning ? null : { destination: destination.id, sound: sound.id })
          }
        >
          <Radio className="size-4" />
        </Button>
        <Button
          variant="hardware"
          size="icon"
          active={outcome === "sent"}
          title={outcome === "sent" ? m.sent : m.testHint}
          aria-label={m.test}
          disabled={destination.port === ""}
          onClick={() => void test()}
        >
          {outcome === "sent" ? <Check className="size-4" /> : <Send className="size-4" />}
        </Button>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <Button size="icon" title={m.more} aria-label={`${m.more} (${sound.name})`}>
              <Ellipsis className="size-4" />
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content align="end" sideOffset={4} className={menuContent}>
              <DropdownMenu.Item
                className={menuItem}
                onSelect={() => store().duplicateSound(destination.id, sound.id)}
              >
                <Copy className="size-4" />
                {m.duplicateSound}
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className={menuItem}
                onSelect={() => store().removeSound(destination.id, sound.id)}
              >
                <Trash2 className="size-4" />
                {m.removeSound}
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      {learning && <p className="mt-1 pl-6 text-xs text-fg-muted">{m.learning}</p>}
      {controlsShown && sound.controls.length > 0 && (
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 pl-6">
          {sound.controls.map((control, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a controller has no identity but its place
            <div key={index} className="flex items-center gap-2">
              <Named name={m.controller}>
                <Stepper
                  label={m.controller}
                  value={control.controller}
                  {...MIDI_DATA}
                  format={String}
                  onChange={(controller) => setControl(index, { controller })}
                />
              </Named>
              <Named name={m.value}>
                <Stepper
                  label={m.value}
                  value={control.value}
                  {...MIDI_DATA}
                  format={String}
                  onChange={(value) => setControl(index, { value })}
                />
              </Named>
              <Button
                size="icon"
                title={m.removeControl}
                aria-label={m.removeControl}
                onClick={() => change({ controls: sound.controls.filter((_, i) => i !== index) })}
              >
                <X className="size-3.5" />
              </Button>
            </div>
          ))}
          <Button title={m.addControlHint} onClick={addControl}>
            <Plus className="size-3.5" />
            {m.addControl}
          </Button>
        </div>
      )}
      {outcome && outcome !== "sent" && (
        <p role="alert" className="mt-1 pl-6 text-xs text-accent">
          {outcome}
        </p>
      )}
    </li>
  );
}

/** The sounds of a destination as a table, with its own commands: search, add. */
function SoundTable({ destination }: { destination: MidiDestination }) {
  const { sounds } = destination;
  const [query, setQuery] = useState("");
  /** The sound just added, to bring it into sight */
  const [added, setAdded] = useState<string | null>(null);
  const long = sounds.length >= SEARCH_FROM;
  const wanted = query.trim().toLowerCase();
  const shown = wanted ? sounds.filter((s) => s.name.toLowerCase().includes(wanted)) : sounds;

  const addKey = (
    <Button
      variant={sounds.length === 0 ? "primary" : "hardware"}
      onClick={() => {
        setQuery("");
        setAdded(store().addSound(destination.id));
      }}
    >
      <Plus className="size-4" />
      {m.addSound}
    </Button>
  );

  return (
    <>
      <div className="mt-3 flex items-center gap-3">
        <p className="panel-label flex-1 text-fg-muted">
          {m.sounds} · {sounds.length}
        </p>
        {long && (
          <SearchField value={query} onChange={setQuery} label={m.searchSounds} className="w-44" />
        )}
        {addKey}
      </div>
      {sounds.length === 0 ? (
        <p className="mt-1 text-xs text-fg-subtle">{m.noSounds}</p>
      ) : (
        <>
          <div
            aria-hidden
            className={cn(
              SOUND_COLUMNS,
              "mt-1.5 border-b border-border pb-1 text-[11px] text-fg-subtle",
            )}
          >
            <span />
            <span>{m.sound}</span>
            <span className="text-center">{m.program}</span>
            <span className="text-center">{m.bank}</span>
            <span className="text-center">{m.controller}</span>
          </div>
          <ul className="divide-y divide-border">
            {shown.map((sound) => (
              <SoundRow
                key={sound.id}
                destination={destination}
                sound={sound}
                reveal={sound.id === added}
              />
            ))}
          </ul>
          {shown.length === 0 && <p className="py-2 text-xs text-fg-subtle">{m.noSoundFound}</p>}
          {/* A long list: the key is at hand at its end too, where the new sound lands */}
          {long && <div className="mt-1.5 flex justify-end">{addKey}</div>}
        </>
      )}
    </>
  );
}

/** One destination: its name, port, channel and lead, then its sounds; folds to one line. */
function DestinationCard({
  destination,
  ports,
  open,
  onToggle,
}: {
  destination: MidiDestination;
  ports: string[];
  open: boolean;
  onToggle: () => void;
}) {
  const connected = destination.port !== "" && ports.includes(destination.port);
  const foldHint = open ? m.fold : m.unfold;
  const state = connected ? m.connected : m.notConnected;
  return (
    <li
      className={cn(
        "rounded-panel border bg-well/40",
        open ? "border-border p-3" : "border-transparent px-3 py-1.5",
      )}
    >
      <div className="flex items-center gap-2">
        <Button
          size="icon"
          title={foldHint}
          aria-label={foldHint}
          aria-expanded={open}
          onClick={onToggle}
        >
          {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        </Button>
        <span
          role="img"
          aria-label={state}
          title={state}
          className={cn(
            "size-2 shrink-0 rounded-full",
            connected ? "bg-loop shadow-[0_0_6px_var(--color-loop)]" : "bg-led-off",
          )}
        />
        <InlineName
          value={destination.name}
          label={m.rename}
          onRename={(name) => store().change(destination.id, { name })}
          className="min-w-0 flex-1 text-sm font-medium text-fg"
        />
        {!open && (
          // The summary opens it too: the whole closed row is there to be clicked
          <button
            type="button"
            onClick={onToggle}
            className="min-w-0 truncate text-left text-xs text-fg-subtle hover:text-fg"
          >
            {portName(destination.port)} · {m.channel} {destination.channel} · {m.sounds}{" "}
            {destination.sounds.length}
          </button>
        )}
        <Button
          size="icon"
          title={m.remove}
          aria-label={m.remove}
          onClick={() => store().remove(destination.id)}
        >
          <Trash2 className="size-4" />
        </Button>
      </div>
      {open && (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <PortMenu destination={destination} ports={ports} connected={connected} />
            <Named name={m.channel}>
              <Stepper
                label={m.channel}
                value={destination.channel}
                {...MIDI_CHANNEL}
                defaultValue={MIDI_CHANNEL.default}
                format={String}
                onChange={(channel) => store().change(destination.id, { channel })}
              />
            </Named>
            <Named name={m.lead} title={m.leadHint}>
              <Stepper
                label={m.lead}
                value={destination.lead}
                {...MIDI_LEAD}
                defaultValue={MIDI_LEAD.default}
                format={(lead) => `${lead} ms`}
                onChange={(lead) => store().change(destination.id, { lead })}
              />
            </Named>
            <Named name={m.firstProgram} title={m.firstProgramHint}>
              <Stepper
                label={m.firstProgram}
                value={destination.firstProgram}
                {...MIDI_FIRST_PROGRAM}
                defaultValue={MIDI_FIRST_PROGRAM.default}
                format={String}
                onChange={(firstProgram) => store().change(destination.id, { firstProgram })}
              />
            </Named>
          </div>
          <SoundTable destination={destination} />
        </>
      )}
    </li>
  );
}

/** Whether a destination is ready to use: on a port, with at least one sound. */
const ready = (destination: MidiDestination) =>
  destination.port !== "" && destination.sounds.length > 0;

/**
 * Settings → MIDI: where Looplab sends sound changes (plug-ins, devices) and their sounds.
 * The destinations are closed rows (port, channel, number of sounds), one open at a time,
 * so a long list stays readable; with many of them a search field narrows it down. The
 * guide of the first steps shows only until one destination is ready.
 */
export function MidiSettings() {
  const destinations = useMidiOutStore((state) => state.destinations);
  const ports = useMidiOutStore((state) => state.ports);
  // A single destination opens by itself: there is nothing else to choose
  const [openId, setOpenId] = useState<string | null>(() =>
    destinations.length === 1 ? (destinations[0]?.id ?? null) : null,
  );
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const shown = wanted
    ? destinations.filter(
        (d) => d.name.toLowerCase().includes(wanted) || d.port.toLowerCase().includes(wanted),
      )
    : destinations;
  const add = () => {
    setQuery("");
    store().add();
    setOpenId(store().destinations.at(-1)?.id ?? null);
  };

  return (
    <div className="px-4 pb-4">
      <SettingGroup title={m.destinations}>
        {!destinations.some(ready) && <Steps destinations={destinations} />}
        {destinations.length >= SEARCH_FROM && (
          <SearchField value={query} onChange={setQuery} label={m.searchDestinations} />
        )}
        {destinations.length === 0 ? (
          <p className="rounded-panel border border-dashed border-border px-3 py-4 text-sm text-fg-subtle">
            {m.empty}
          </p>
        ) : (
          <ul className="space-y-1.5">
            {shown.map((destination) => (
              <DestinationCard
                key={destination.id}
                destination={destination}
                ports={ports}
                open={openId === destination.id}
                onToggle={() => setOpenId(openId === destination.id ? null : destination.id)}
              />
            ))}
          </ul>
        )}
        {destinations.length > 0 && shown.length === 0 && (
          <p className="text-xs text-fg-subtle">{m.noDestinationFound}</p>
        )}
        <div className="flex justify-end">
          <Button variant={destinations.length === 0 ? "primary" : "hardware"} onClick={add}>
            <Plus className="size-4" />
            {m.add}
          </Button>
        </div>
      </SettingGroup>
    </div>
  );
}
