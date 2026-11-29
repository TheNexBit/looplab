import {
  Cable,
  ChevronDown,
  ChevronRight,
  Plus,
  Replace,
  Send,
  Settings2,
  Trash2,
} from "lucide-react";
import { ContextMenu, DropdownMenu } from "radix-ui";
import { type ReactNode, type PointerEvent as ReactPointerEvent, useEffect, useRef } from "react";
import { menuContent, menuItem, menuLabel, menuSeparator, smallKey } from "@/components/ui/menu";
import { withRightClick } from "@/components/ui/Tooltip";
import { dragAlongTime } from "@/features/markers/dragAlongTime";
import { snapTime } from "@/features/markers/snap";
import { LaneHead } from "@/features/waveform/LaneHead";
import { timeAtX } from "@/features/waveform/pointer";
import { percentOfTrack, useTimeStrip } from "@/features/waveform/useTimeStrip";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { sectionColor } from "@/stores/markers";
import {
  findSound,
  type MidiDestination,
  type MidiSound,
  sendSound,
  useMidiOutStore,
} from "@/stores/midiOut";
import { currentPosition, trackDuration, usePlayerStore } from "@/stores/player";
import { useSettingsStore } from "@/stores/settings";
import { type SoundChangeData, useSoundChangesStore } from "@/stores/soundChanges";
import { useUiStore } from "@/stores/ui";
import { laneShown, usedDestinations } from "./cues";

const m = t.midi;

const changes = () => useSoundChangesStore.getState();

/** A long list of destinations or sounds scrolls inside its menu instead of leaving the screen. */
const longMenu = cn(menuContent, "max-h-80 overflow-y-auto");

/** The parts of a Radix menu the shared entries are made of (context or dropdown). */
type MenuParts = typeof ContextMenu | typeof DropdownMenu;

/** A change of the song with the destination it goes to. */
interface Placed {
  change: SoundChangeData;
  destination: MidiDestination;
}

const Dot = ({ color }: { color: number }) => (
  <span
    aria-hidden
    className="size-2.5 shrink-0 rounded-full"
    style={{ background: sectionColor(color) }}
  />
);

/** One entry per sound of `destination`: choosing it puts that sound at `at()`. */
function SoundEntries({
  parts: { Item },
  destination,
  at,
}: {
  parts: MenuParts;
  destination: MidiDestination;
  at: () => number;
}) {
  if (destination.sounds.length === 0) {
    return (
      <Item disabled className={menuItem}>
        {m.noSoundsYet}
      </Item>
    );
  }
  return destination.sounds.map((sound) => (
    <Item
      key={sound.id}
      className={menuItem}
      onSelect={() => changes().add(at(), destination.id, sound.id, trackDuration())}
    >
      <Dot color={sound.color} />
      {sound.name}
    </Item>
  ));
}

/** One sub-menu per destination, holding its sounds: however many plug-ins, one entry each. */
function DestinationEntries({
  parts,
  destinations,
  at,
}: {
  parts: MenuParts;
  destinations: MidiDestination[];
  at: () => number;
}) {
  const { Item, Sub, SubTrigger, SubContent, Portal } = parts;
  if (destinations.length === 0) {
    return (
      <Item disabled className={menuItem}>
        {m.noSoundsYet}
      </Item>
    );
  }
  return destinations.map((destination) => (
    <Sub key={destination.id}>
      <SubTrigger className={menuItem}>
        <Cable className="size-4" />
        <span className="truncate">{destination.name}</span>
      </SubTrigger>
      <Portal>
        <SubContent className={longMenu}>
          <SoundEntries parts={parts} destination={destination} at={at} />
        </SubContent>
      </Portal>
    </Sub>
  ));
}

/**
 * What can be put at `at()`: the sounds of the row's own destination (`own`) first, the
 * other destinations with sounds under «Other destination» (or straight away on a row with
 * none of its own), then the lane's commands.
 */
function AddEntries({
  parts,
  own,
  others,
  heading,
  at,
}: {
  parts: MenuParts;
  own: MidiDestination | null;
  others: MidiDestination[];
  heading: string;
  at: () => number;
}) {
  const { Item, Label, Separator, Sub, SubTrigger, SubContent, Portal } = parts;
  const any = useSoundChangesStore((s) => s.changes.length > 0);
  const [single] = others;
  return (
    <>
      <Label className={menuLabel}>{heading}</Label>
      {own ? (
        <SoundEntries parts={parts} destination={own} at={at} />
      ) : others.length === 1 && single ? (
        <SoundEntries parts={parts} destination={single} at={at} />
      ) : (
        <DestinationEntries parts={parts} destinations={others} at={at} />
      )}
      {own && others.length > 0 && (
        <Sub>
          <SubTrigger className={menuItem}>
            <Plus className="size-4" />
            {m.otherDestination}
          </SubTrigger>
          <Portal>
            <SubContent className={longMenu}>
              <DestinationEntries parts={parts} destinations={others} at={at} />
            </SubContent>
          </Portal>
        </Sub>
      )}
      <Separator className={menuSeparator} />
      <Item className={menuItem} onSelect={() => useUiStore.getState().openSettings("midi")}>
        <Settings2 className="size-4" />
        {m.manage}
      </Item>
      <Item disabled={!any} className={menuItem} onSelect={() => changes().clear()}>
        <Trash2 className="size-4" />
        {m.clearChanges}
      </Item>
    </>
  );
}

/**
 * Right-click menu of a change: hear it, give it another sound, delete it. `sound` is the
 * one it calls up (none if deleted since), `name` what it is shown as, `send` plays it now.
 */
function ChangeMenu({
  change,
  destination,
  sound,
  name,
  send,
  children,
}: {
  change: SoundChangeData;
  destination: MidiDestination;
  sound: MidiSound | undefined;
  name: string;
  send: () => void;
  children: ReactNode;
}) {
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className={menuContent}>
          <ContextMenu.Label className={menuLabel}>
            {m.thisChange(`${destination.name} · ${name}`)}
          </ContextMenu.Label>
          <ContextMenu.Item
            disabled={!sound || destination.port === ""}
            className={menuItem}
            onSelect={send}
          >
            <Send className="size-4" />
            {m.sendNow}
          </ContextMenu.Item>
          <ContextMenu.Sub>
            <ContextMenu.SubTrigger className={menuItem}>
              <Replace className="size-4" />
              {m.changeSound}
            </ContextMenu.SubTrigger>
            <ContextMenu.Portal>
              <ContextMenu.SubContent className={longMenu}>
                <ContextMenu.RadioGroup
                  value={change.sound}
                  onValueChange={(next) => changes().setSound(change.id, next)}
                >
                  {destination.sounds.map((option) => (
                    <ContextMenu.RadioItem
                      key={option.id}
                      value={option.id}
                      className={cn(menuItem, "data-[state=checked]:text-accent")}
                    >
                      <Dot color={option.color} />
                      {option.name}
                    </ContextMenu.RadioItem>
                  ))}
                </ContextMenu.RadioGroup>
              </ContextMenu.SubContent>
            </ContextMenu.Portal>
          </ContextMenu.Sub>
          <ContextMenu.Separator className={menuSeparator} />
          <ContextMenu.Item className={menuItem} onSelect={() => changes().remove(change.id)}>
            <Trash2 className="size-4" />
            {m.removeChange}
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

/** Moves a change with the pointer; a click without moving takes the playhead to it. */
function dragChange(event: ReactPointerEvent, area: HTMLElement | null, change: SoundChangeData) {
  if (!area) return;
  const pressed = timeAtX(area, event.clientX);
  const grab = pressed - change.time;
  dragAlongTime(
    event,
    area,
    (time) => changes().move(change.id, snapTime(time - grab, area), trackDuration()),
    () => usePlayerStore.getState().seek(change.time),
  );
}

/**
 * Lamp of a row: flashes green when a sound of one of `ids` leaves while playing, amber if its
 * port is not there.
 */
function SentLamp({ ids }: { ids: string[] }) {
  const count = useMidiOutStore((s) => ids.reduce((sum, id) => sum + (s.sent[id]?.n ?? 0), 0));
  const failed = useMidiOutStore((s) => ids.some((id) => s.sent[id]?.ok === false));
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (count > 0) {
      ref.current?.animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], 700);
    }
  }, [count]);
  return (
    <span
      ref={ref}
      aria-hidden
      className={cn(
        "size-2 shrink-0 rounded-full opacity-0",
        failed
          ? "bg-accent shadow-[0_0_6px_var(--color-accent)]"
          : "bg-loop shadow-[0_0_6px_var(--color-loop)]",
      )}
    />
  );
}

/** The key that gathers the rows of the lane on one row, or spreads them again. */
function FoldKey({ folded }: { folded: boolean }) {
  const label = folded ? m.unfoldLane : m.foldLane;
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-expanded={!folded}
      onClick={() => useSettingsStore.getState().update({ soundLaneFolded: !folded })}
      className={cn(smallKey, "size-4")}
    >
      {folded ? <ChevronRight className="size-3" /> : <ChevronDown className="size-3" />}
    </button>
  );
}

/** The + of a row's head: what can be put at the playhead. */
function AddKey({
  own,
  others,
  label,
}: {
  own: MidiDestination | null;
  others: MidiDestination[];
  label: string;
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          title={m.addAtPlayhead}
          aria-label={`${m.addAtPlayhead} (${label})`}
          className={cn(smallKey, "size-4")}
        >
          <Plus className="size-3" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={4} className={longMenu}>
          <AddEntries
            parts={DropdownMenu}
            own={own}
            others={others}
            heading={m.addAtPlayhead}
            at={currentPosition}
          />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/**
 * One row of the lane: its head in the column of heads, then its changes as flags along the
 * time. Sections are full blocks, changes are flags on their place: the two lanes read apart
 * at a glance. The thin line after a flag shows how long its sound holds on the row.
 */
function Row({
  width,
  icon,
  name,
  ids,
  own,
  others,
  placed,
}: {
  width: string;
  icon: ReactNode;
  name: string;
  /** The destinations whose sends light the row's lamp */
  ids: string[];
  /** The destination of the row; none on the row that gathers them all */
  own: MidiDestination | null;
  /** The other destinations with sounds, for adding */
  others: MidiDestination[];
  placed: Placed[];
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const strip = useTimeStrip();
  const duration = usePlayerStore((s) => s.track?.duration ?? 0);
  /** Where the right click that opened the menu fell */
  const clicked = useRef(0);
  const timeAt = (clientX: number) =>
    trackRef.current ? snapTime(timeAtX(trackRef.current, clientX), trackRef.current) : 0;

  return (
    <div className="flex h-5 gap-1">
      <LaneHead width={width} icon={icon} name={name}>
        <SentLamp ids={ids} />
        <AddKey own={own} others={others} label={name} />
      </LaneHead>
      <div
        ref={trackRef}
        className="relative min-w-0 flex-1 overflow-hidden rounded-control border-b border-dashed border-edge bg-well/40"
      >
        <ContextMenu.Root>
          <ContextMenu.Trigger asChild>
            {/* The row itself: click moves the playhead, right-click adds a change there */}
            <button
              type="button"
              tabIndex={-1}
              aria-label={m.laneHint(name)}
              className="absolute inset-0 cursor-crosshair"
              title={withRightClick(m.laneHint(name), m.laneRightClick)}
              onContextMenu={(event) => {
                clicked.current = timeAt(event.clientX);
              }}
              onPointerDown={(event) => {
                if (event.button === 0) usePlayerStore.getState().seek(timeAt(event.clientX));
              }}
            />
          </ContextMenu.Trigger>
          <ContextMenu.Portal>
            <ContextMenu.Content className={longMenu}>
              <AddEntries
                parts={ContextMenu}
                own={own}
                others={others}
                heading={m.addHere(name)}
                at={() => clicked.current}
              />
            </ContextMenu.Content>
          </ContextMenu.Portal>
        </ContextMenu.Root>
        {placed.length === 0 && (
          <p className="pointer-events-none absolute inset-0 flex items-center truncate px-3 text-[11px] text-fg-subtle">
            {m.laneEmpty}
          </p>
        )}
        <div ref={strip} className="pointer-events-none absolute top-0 bottom-0">
          {placed.map(({ change, destination }, index) => {
            const sound = findSound(destination, change.sound);
            const soundName = sound?.name ?? m.missingSound;
            const send = () => {
              if (sound) void sendSound(destination, sound);
            };
            const left = percentOfTrack(change.time, duration);
            const end = placed[index + 1]?.change.time ?? duration;
            const color = sound ? sectionColor(sound.color) : "var(--color-fg-subtle)";
            return (
              // As wide as the sound holds, so a long name never covers the next flag
              <div
                key={change.id}
                className="absolute top-0 bottom-0 overflow-hidden"
                style={{
                  left: `${left}%`,
                  width: `${Math.max(0, percentOfTrack(end, duration) - left)}%`,
                }}
              >
                <span
                  aria-hidden
                  className="absolute right-0 bottom-0 left-0 h-0.5 opacity-50"
                  style={{ background: color }}
                />
                <ChangeMenu
                  change={change}
                  destination={destination}
                  sound={sound}
                  name={soundName}
                  send={send}
                >
                  <button
                    type="button"
                    title={withRightClick(
                      `${destination.name} → ${soundName} — ${m.changeClick}`,
                      m.changeRightClick,
                    )}
                    onPointerDown={(event) => dragChange(event, trackRef.current, change)}
                    onDoubleClick={send}
                    className={cn(
                      "pointer-events-auto relative flex h-full max-w-full cursor-grab items-center border-l-2 transition-[filter] hover:brightness-125 active:cursor-grabbing",
                      !sound && "border-dashed",
                    )}
                    style={{ borderLeftColor: color }}
                  >
                    <span
                      className={cn(
                        "pointer-events-none truncate rounded-r-full py-px pr-2 pl-1 text-[10px] leading-[14px] font-semibold",
                        sound ? "text-fg" : "text-fg-subtle",
                      )}
                      style={{ background: `color-mix(in srgb, ${color} 38%, var(--color-well))` }}
                    >
                      {soundName}
                    </span>
                  </button>
                </ChangeMenu>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const cableIcon = <Cable className="size-3 shrink-0 text-accent" aria-hidden />;

/**
 * Lane of sound changes under the sections, aligned with the detailed waveform, its heads in
 * the column of heads (`width`, its class). It has a row only for each destination the song
 * uses, however many plug-ins are set up: a song with none shows one row «Sound changes» to
 * start from, whose + and right-click offer every destination. With two or more rows, the
 * arrow on the first gathers them on one row (remembered). Shown once a destination has a
 * sound (Settings → MIDI), so players without MIDI never see it.
 */
export function SoundLane({ width }: { width: string }) {
  const destinations = useMidiOutStore((s) => s.destinations);
  const all = useSoundChangesStore((s) => s.changes);
  const folded = useSettingsStore((s) => s.soundLaneFolded);
  if (!laneShown(destinations, all)) return null;

  const used = usedDestinations(destinations, all);
  const withSounds = destinations.filter((d) => d.sounds.length > 0);
  const foldable = used.length > 1;
  const placedOn = (some: MidiDestination[]): Placed[] =>
    all
      .flatMap((change) => {
        const destination = some.find((d) => d.id === change.destination);
        return destination ? [{ change, destination }] : [];
      })
      .sort((a, b) => a.change.time - b.change.time);

  // One row: the song uses no destination yet, or its rows are gathered
  if (used.length === 0 || (foldable && folded)) {
    return (
      <section aria-label={m.lane} className="flex shrink-0 flex-col">
        <Row
          width={width}
          icon={foldable ? <FoldKey folded /> : cableIcon}
          name={foldable ? `${m.lane} · ${used.length}` : m.lane}
          ids={used.map((d) => d.id)}
          own={null}
          others={withSounds}
          placed={placedOn(used)}
        />
      </section>
    );
  }
  return (
    <section aria-label={m.lane} className="flex shrink-0 flex-col gap-px">
      {used.map((destination, index) => (
        <Row
          key={destination.id}
          width={width}
          icon={index === 0 && foldable ? <FoldKey folded={false} /> : cableIcon}
          name={destination.name}
          ids={[destination.id]}
          own={destination}
          others={withSounds.filter((d) => d.id !== destination.id)}
          placed={placedOn([destination])}
        />
      ))}
    </section>
  );
}
