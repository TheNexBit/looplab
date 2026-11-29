//! MIDI output commands.

use tauri::State;

use super::{AppError, ErrorKind};
use crate::midi_cues::{MidiCue, MidiCues};
use crate::midi_out::{MidiMessage, MidiOut, MidiOutError};

/// Names of the MIDI output ports connected now (the UI also gets `MidiOutputs` on changes).
#[tauri::command]
#[specta::specta]
pub fn midi_outputs() -> Vec<String> {
    MidiOut::ports()
}

/// Sends `messages`, in order, to the output port called `port`.
#[tauri::command]
#[specta::specta]
pub fn send_midi(
    out: State<'_, MidiOut>,
    port: String,
    messages: Vec<MidiMessage>,
) -> Result<(), AppError> {
    out.send(&port, &messages).map_err(|err| {
        let kind = match err {
            MidiOutError::Missing(_) => ErrorKind::MidiPortMissing,
            MidiOutError::Failed(_) => ErrorKind::MidiSendFailed,
        };
        AppError::new(kind, err)
    })
}

/// The sound changes of the open song, replacing the ones before (see `midi_cues`).
#[tauri::command]
#[specta::specta]
pub fn set_midi_cues(cues: State<'_, MidiCues>, list: Vec<MidiCue>) {
    cues.set(list);
}
