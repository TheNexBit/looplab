//! MIDI outputs: program changes and other messages sent to plug-ins and devices.
//!
//! A port is opened the first time something is sent to it and kept open; one unplugged (or
//! that stopped answering) is dropped and opened again at the next send. What is sent is
//! remembered for a moment: a loopback port (loopMIDI, a Windows loopback endpoint) hands it
//! straight back to Looplab's own inputs, where it must not run a pedal action.

use std::collections::{HashMap, VecDeque};
use std::fmt;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use midir::{MidiOutput, MidiOutputConnection};
use serde::{Deserialize, Serialize};
use tauri_specta::Event;

use crate::state::lock;

/// The name Looplab's own MIDI ports go by (the inputs of `midi.rs` too).
pub(crate) const CLIENT: &str = "Looplab";
/// A message coming back within this long of being sent is its own echo.
const ECHO: Duration = Duration::from_millis(250);
/// More than a burst of bank and program changes; older ones cannot be echoes any more.
const REMEMBERED: usize = 64;

/// A message Looplab can send. Channels are 1..16, as written on devices.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum MidiMessage {
    /// Program 0..127; with a bank (0..16383) its two bank select messages go first
    #[serde(rename_all = "camelCase")]
    Program {
        channel: u8,
        program: u8,
        bank: Option<u16>,
    },
    #[serde(rename_all = "camelCase")]
    Cc {
        channel: u8,
        controller: u8,
        value: u8,
    },
    #[serde(rename_all = "camelCase")]
    NoteOn { channel: u8, note: u8, velocity: u8 },
    #[serde(rename_all = "camelCase")]
    NoteOff { channel: u8, note: u8 },
}

impl MidiMessage {
    /// The raw messages, in the order they must be sent. Out-of-range values are clamped.
    pub fn bytes(self) -> Vec<[u8; 3]> {
        let on = |channel: u8| channel.clamp(1, 16) - 1;
        let data = |value: u8| value.min(127);
        match self {
            Self::Program {
                channel,
                program,
                bank,
            } => {
                let mut out = Vec::with_capacity(3);
                if let Some(bank) = bank {
                    let bank = bank.min(16_383);
                    out.push([0xB0 | on(channel), 0, (bank >> 7) as u8]);
                    out.push([0xB0 | on(channel), 32, (bank & 0x7F) as u8]);
                }
                // Two bytes: the third is never sent (see `len`)
                out.push([0xC0 | on(channel), data(program), 0]);
                out
            }
            Self::Cc {
                channel,
                controller,
                value,
            } => vec![[0xB0 | on(channel), data(controller), data(value)]],
            Self::NoteOn {
                channel,
                note,
                velocity,
            } => vec![[0x90 | on(channel), data(note), data(velocity)]],
            Self::NoteOff { channel, note } => vec![[0x80 | on(channel), data(note), 0]],
        }
    }
}

/// Bytes of a raw message: program changes have two, the others Looplab sends three.
fn len(message: &[u8; 3]) -> usize {
    if message[0] & 0xF0 == 0xC0 { 2 } else { 3 }
}

/// The output ports now present, sent to the UI whenever the list changes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, specta::Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct MidiOutputs {
    pub ports: Vec<String>,
}

#[derive(Debug)]
pub enum MidiOutError {
    /// No port of that name is connected now
    Missing(String),
    Failed(String),
}

impl fmt::Display for MidiOutError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Self::Missing(port) => write!(f, "MIDI output not found: {port}"),
            Self::Failed(detail) => write!(f, "MIDI output failed: {detail}"),
        }
    }
}

#[derive(Default)]
struct Inner {
    open: HashMap<String, MidiOutputConnection>,
    sent: VecDeque<(Instant, [u8; 3])>,
}

/// Every open MIDI output, shared by the commands and the input listener.
#[derive(Default)]
pub struct MidiOut {
    inner: Mutex<Inner>,
}

impl MidiOut {
    /// Names of the output ports connected now.
    pub fn ports() -> Vec<String> {
        let Ok(output) = MidiOutput::new(CLIENT) else {
            return Vec::new();
        };
        output
            .ports()
            .iter()
            .filter_map(|port| output.port_name(port).ok())
            .collect()
    }

    /// Sends `messages` to the port called `port`, opening it if needed. A port that fails is
    /// closed and tried once more from scratch (it may have been unplugged and plugged back).
    pub fn send(&self, port: &str, messages: &[MidiMessage]) -> Result<(), MidiOutError> {
        let raw: Vec<[u8; 3]> = messages.iter().flat_map(|m| m.bytes()).collect();
        let mut inner = lock(&self.inner);
        let first = Self::send_raw(&mut inner, port, &raw);
        if matches!(first, Err(MidiOutError::Failed(_))) {
            inner.open.remove(port);
            return Self::send_raw(&mut inner, port, &raw);
        }
        first
    }

    fn send_raw(inner: &mut Inner, port: &str, raw: &[[u8; 3]]) -> Result<(), MidiOutError> {
        if !inner.open.contains_key(port) {
            let output =
                MidiOutput::new(CLIENT).map_err(|e| MidiOutError::Failed(e.to_string()))?;
            let found = output
                .ports()
                .into_iter()
                .find(|candidate| output.port_name(candidate).is_ok_and(|name| name == port))
                .ok_or_else(|| MidiOutError::Missing(port.to_owned()))?;
            let connection = output
                .connect(&found, "looplab-output")
                .map_err(|e| MidiOutError::Failed(e.to_string()))?;
            inner.open.insert(port.to_owned(), connection);
        }
        let Inner { open, sent } = inner;
        let Some(connection) = open.get_mut(port) else {
            return Err(MidiOutError::Missing(port.to_owned()));
        };
        for message in raw {
            // Remembered before it leaves: a loopback can hand it back at once
            if sent.len() == REMEMBERED {
                sent.pop_front();
            }
            sent.push_back((Instant::now(), *message));
            connection
                .send(&message[..len(message)])
                .map_err(|e| MidiOutError::Failed(e.to_string()))?;
        }
        Ok(())
    }

    /// True when `bytes`, just received, is a message Looplab sent a moment ago coming back
    /// through a loopback port. Each sent message excuses one echo.
    pub fn is_echo(&self, bytes: &[u8]) -> bool {
        let mut inner = lock(&self.inner);
        let now = Instant::now();
        while inner
            .sent
            .front()
            .is_some_and(|(at, _)| now.duration_since(*at) > ECHO)
        {
            inner.sent.pop_front();
        }
        let found = inner
            .sent
            .iter()
            .position(|(_, message)| message[..len(message)] == *bytes);
        found.is_some_and(|index| inner.sent.remove(index).is_some())
    }

    /// Closes the outputs whose port is gone, so plugging it back opens a fresh connection.
    pub fn keep_only(&self, present: &[String]) {
        lock(&self.inner)
            .open
            .retain(|name, _| present.contains(name));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_program_change_has_two_bytes_and_the_channel_as_written() {
        let message = MidiMessage::Program {
            channel: 2,
            program: 5,
            bank: None,
        };
        let raw = message.bytes();
        assert_eq!(raw.len(), 1);
        assert_eq!(raw[0][..len(&raw[0])], [0xC1, 5]);
    }

    #[test]
    fn a_bank_goes_before_its_program() {
        let raw = MidiMessage::Program {
            channel: 1,
            program: 3,
            bank: Some(130),
        }
        .bytes();
        assert_eq!(raw, vec![[0xB0, 0, 1], [0xB0, 32, 2], [0xC0, 3, 0]]);
    }

    #[test]
    fn values_out_of_range_are_clamped() {
        let raw = MidiMessage::Cc {
            channel: 40,
            controller: 200,
            value: 255,
        }
        .bytes();
        assert_eq!(raw, vec![[0xBF, 127, 127]]);
    }

    #[test]
    fn a_sent_message_coming_back_is_an_echo_once() {
        let out = MidiOut::default();
        lock(&out.inner)
            .sent
            .push_back((Instant::now(), [0xC0, 7, 0]));
        assert!(!out.is_echo(&[0xC0, 8]));
        assert!(out.is_echo(&[0xC0, 7]));
        // The pedal sending the same program right after is the user's, not an echo
        assert!(!out.is_echo(&[0xC0, 7]));
    }

    #[test]
    fn an_old_message_is_no_echo() {
        let out = MidiOut::default();
        let long_ago = Instant::now().checked_sub(ECHO * 2).unwrap();
        lock(&out.inner).sent.push_back((long_ago, [0xC0, 7, 0]));
        assert!(!out.is_echo(&[0xC0, 7]));
    }
}
