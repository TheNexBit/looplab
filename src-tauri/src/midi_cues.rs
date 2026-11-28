//! Sound changes along the song: MIDI messages sent when the playhead reaches them.
//!
//! The UI hands over the open song's cues (already resolved to a port and raw messages); a
//! thread follows the engine's playhead and sends each one as it is passed. After anything that
//! is not plain playing forward (Play pressed, a seek, a loop starting over, another song) it
//! "chases": every destination gets the sound that holds at that place, unless it already has
//! it. So the plug-in is never left on the wrong sound, and a sound is never sent twice.
//! It runs here, not in the UI: it keeps time with the window in the background too.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use audio_engine::time;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use tauri_specta::Event;

use crate::midi_out::{MidiMessage, MidiOut};
use crate::state::{AppState, lock};

/// How often the playhead is read while playing: a program change lands within a few
/// milliseconds of its place.
const PLAYING: Duration = Duration::from_millis(2);
/// Paused: only seeks and new cues matter.
const IDLE: Duration = Duration::from_millis(25);
/// The playhead moving forward by more than this between two reads is a jump, not playing
/// (seconds of the track; reads are 2 ms apart, a slow machine may skip a few).
const JUMP: f64 = 0.5;

/// One sound change of the open song.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct MidiCue {
    /// Seconds of the track at which it is sent: its place, less the destination's lead
    pub at: f64,
    /// The destination (any stable text): chasing keeps one current sound for each
    pub destination: String,
    /// Output port name
    pub port: String,
    pub messages: Vec<MidiMessage>,
}

/// A sound change just sent (or that could not be: its port is not there), for the lamp of
/// its row in the UI.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, specta::Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct MidiCueSent {
    pub destination: String,
    pub ok: bool,
}

/// The cues of the open song, sorted by time, and a number that changes with every new set.
#[derive(Default)]
pub struct MidiCues {
    inner: Mutex<(u64, Arc<Vec<MidiCue>>)>,
}

impl MidiCues {
    pub fn set(&self, mut cues: Vec<MidiCue>) {
        cues.retain(|cue| cue.at.is_finite() && !cue.messages.is_empty());
        cues.sort_by(|a, b| a.at.total_cmp(&b.at));
        let mut inner = lock(&self.inner);
        inner.0 += 1;
        inner.1 = Arc::new(cues);
    }

    fn get(&self) -> (u64, Arc<Vec<MidiCue>>) {
        let inner = lock(&self.inner);
        (inner.0, Arc::clone(&inner.1))
    }
}

/// What the follower remembers between two reads of the playhead.
#[derive(Default)]
struct Follower {
    /// Set of cues the memory below belongs to
    generation: u64,
    /// Where the playhead was at the last read while playing forward
    last: Option<f64>,
    /// What each destination was last sent, so chasing never repeats it
    current: HashMap<String, Vec<MidiMessage>>,
}

impl Follower {
    /// The cues to send now that the playhead is at `position`, in order.
    fn step<'a>(
        &mut self,
        generation: u64,
        cues: &'a [MidiCue],
        position: f64,
        playing: bool,
    ) -> Vec<&'a MidiCue> {
        let fresh = generation != self.generation;
        self.generation = generation;
        let forward = self
            .last
            .filter(|_| playing && !fresh)
            .filter(|last| position >= *last && position - *last <= JUMP);
        let due: Vec<&MidiCue> = match forward {
            // Playing on: every cue passed since the last read, repeated sounds included
            // (they are sorted by time: two binary searches find where those start and end)
            Some(last) => {
                let from = cues.partition_point(|cue| cue.at <= last);
                let to = cues.partition_point(|cue| cue.at <= position);
                cues.get(from..to).unwrap_or_default().iter().collect()
            }
            // Paused and still: nothing new
            None if !playing && !fresh && self.last == Some(position) => Vec::new(),
            // Anything else: the sound that holds here for each destination, if it changed
            None => {
                let mut holding: Vec<&MidiCue> = Vec::new();
                for cue in cues.iter().filter(|cue| cue.at <= position) {
                    holding.retain(|held| held.destination != cue.destination);
                    holding.push(cue);
                }
                holding
                    .into_iter()
                    .filter(|cue| self.current.get(&cue.destination) != Some(&cue.messages))
                    .collect()
            }
        };
        for cue in &due {
            self.current
                .insert(cue.destination.clone(), cue.messages.clone());
        }
        self.last = Some(position);
        due
    }
}

/// Follows the playhead and sends the cues, for as long as the app runs.
pub fn spawn_cue_follower(app: AppHandle) {
    std::thread::spawn(move || {
        let mut follower = Follower::default();
        loop {
            let Some(engine) = app.state::<AppState>().running_engine() else {
                std::thread::sleep(IDLE);
                continue;
            };
            let status = engine.status();
            let position = time::frames_to_seconds(status.position_frames, engine.sample_rate());
            let (generation, cues) = app.state::<MidiCues>().get();
            for cue in follower.step(generation, &cues, position, status.playing) {
                // A port unplugged mid-song: the next cue tries again, the music goes on
                let ok = app
                    .state::<MidiOut>()
                    .send(&cue.port, &cue.messages)
                    .is_ok();
                let _ = MidiCueSent {
                    destination: cue.destination.clone(),
                    ok,
                }
                .emit(&app);
            }
            std::thread::sleep(if status.playing { PLAYING } else { IDLE });
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cue(at: f64, destination: &str, program: u8) -> MidiCue {
        MidiCue {
            at,
            destination: destination.into(),
            port: "port".into(),
            messages: vec![MidiMessage::Program {
                channel: 1,
                program,
                bank: None,
            }],
        }
    }

    fn programs(due: Vec<&MidiCue>) -> Vec<u8> {
        due.iter()
            .map(|cue| match cue.messages[0] {
                MidiMessage::Program { program, .. } => program,
                _ => unreachable!(),
            })
            .collect()
    }

    #[test]
    fn a_cue_is_sent_when_the_playhead_passes_it() {
        let cues = [cue(0.0, "amp", 1), cue(10.0, "amp", 2)];
        let mut follower = Follower::default();
        // The song opens paused at 0: its first sound goes out at once
        assert_eq!(programs(follower.step(1, &cues, 0.0, false)), [1]);
        assert!(follower.step(1, &cues, 0.0, false).is_empty());
        // Play: nothing until 10 s is passed, then once
        assert!(follower.step(1, &cues, 0.0, true).is_empty());
        assert!(follower.step(1, &cues, 9.999, true).is_empty());
        assert_eq!(programs(follower.step(1, &cues, 10.001, true)), [2]);
        assert!(follower.step(1, &cues, 10.003, true).is_empty());
    }

    #[test]
    fn a_jump_gets_the_sound_that_holds_there() {
        let cues = [cue(0.0, "amp", 1), cue(10.0, "amp", 2), cue(20.0, "amp", 3)];
        let mut follower = Follower::default();
        follower.step(1, &cues, 0.0, true);
        // Seek far ahead while playing: only the sound of that place, not the ones skipped
        assert_eq!(programs(follower.step(1, &cues, 25.0, true)), [3]);
        // A loop starting over (back to 12 s): sound 2 again
        assert_eq!(programs(follower.step(1, &cues, 12.0, true)), [2]);
        // Back inside the same sound: it is already there, nothing is sent
        follower.step(1, &cues, 15.0, true);
        assert!(follower.step(1, &cues, 11.0, true).is_empty());
    }

    #[test]
    fn a_seek_while_paused_chases_too() {
        let cues = [cue(0.0, "amp", 1), cue(10.0, "amp", 2)];
        let mut follower = Follower::default();
        follower.step(1, &cues, 0.0, false);
        assert_eq!(programs(follower.step(1, &cues, 14.0, false)), [2]);
        assert!(follower.step(1, &cues, 14.0, false).is_empty());
        // Play from there: nothing again
        assert!(follower.step(1, &cues, 14.0, true).is_empty());
    }

    #[test]
    fn each_destination_keeps_its_own_sound() {
        let cues = [cue(0.0, "amp", 1), cue(5.0, "fx", 7), cue(10.0, "amp", 2)];
        let mut follower = Follower::default();
        assert_eq!(programs(follower.step(1, &cues, 12.0, false)), [7, 2]);
    }

    #[test]
    fn the_same_sound_twice_in_a_row_is_sent_when_played_through() {
        // Playing forward every cue goes out: the player may have changed sound by hand
        let cues = [cue(0.0, "amp", 1), cue(10.0, "amp", 1)];
        let mut follower = Follower::default();
        follower.step(1, &cues, 9.999, true);
        assert_eq!(programs(follower.step(1, &cues, 10.0, true)), [1]);
    }

    #[test]
    fn new_cues_are_chased_from_where_the_playhead_is() {
        let mut follower = Follower::default();
        follower.step(1, &[cue(0.0, "amp", 1)], 30.0, true);
        // Another song (or an edit): its sound for this place, also while playing on
        let next = [cue(0.0, "amp", 4), cue(40.0, "amp", 5)];
        assert_eq!(programs(follower.step(2, &next, 30.002, true)), [4]);
        // An edit that leaves the sound of this place alone sends nothing
        assert!(follower.step(3, &next, 30.004, true).is_empty());
    }

    #[test]
    fn cues_without_messages_or_time_are_left_out() {
        let cues = MidiCues::default();
        let mut empty = cue(1.0, "amp", 1);
        empty.messages.clear();
        cues.set(vec![
            cue(5.0, "amp", 2),
            empty,
            cue(f64::NAN, "amp", 3),
            cue(1.0, "amp", 1),
        ]);
        let (generation, kept) = cues.get();
        assert_eq!(generation, 1);
        assert_eq!(kept.iter().map(|c| c.at).collect::<Vec<_>>(), [1.0, 5.0]);
    }
}
