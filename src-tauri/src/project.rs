//! The project of each track (markers, sections, loops, tempo, mix…), kept in the library.
//!
//! The schema lives here only: the TypeScript types are generated from it. A project is stored
//! as JSON in the `projects` table, keyed by the track's path; a fingerprint of the file's
//! content finds it again when the track is moved, renamed or copied.

use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use audio_engine::{ChannelMode, EqSettings};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

use crate::db::{LibraryError, path_key};
use crate::hash::fnv1a;

/// Bumped when the format changes in a way older readers cannot handle.
pub const VERSION: u32 = 1;
/// Bytes read at the start and at the end of a track for its fingerprint.
const FINGERPRINT_SPAN: u64 = 64 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub enum MarkerKind {
    /// A point of interest, optionally labelled
    Free,
    /// Start of a bar: numbered in order by the UI
    Beat,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct Marker {
    pub id: String,
    /// Seconds
    pub time: f64,
    pub kind: MarkerKind,
    #[serde(default)]
    pub label: String,
}

/// A part of the track with a name, like a Reaper region: it runs from `start` to `end`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct Section {
    pub id: String,
    /// Seconds
    pub start: f64,
    /// Seconds. Missing in files of versions where a section ran up to the next one: the UI
    /// then gives it the next section's start (or the end of the track)
    #[serde(default)]
    pub end: Option<f64>,
    pub name: String,
    /// Index into the section palette of `theme.css`
    pub color: u8,
    /// The player's own words about it ("watch the bend at 0:42"), shown while it plays
    #[serde(default)]
    pub memo: String,
}

/// A change of sound along the song: at `time` the destination gets one of its sounds (MIDI
/// messages). Both are the ids of the UI's MIDI preferences, where ports and programs live.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct SoundChange {
    pub id: String,
    /// Seconds
    pub time: f64,
    pub destination: String,
    pub sound: String,
}

/// A loop kept under a name, to come back to it later.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct SavedLoop {
    pub id: String,
    pub name: String,
    /// Seconds
    pub start: f64,
    pub end: f64,
    /// The player's own words about it, shown while it plays
    #[serde(default)]
    pub memo: String,
}

/// One step of the practice playlist: a saved loop played a number of times.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistStep {
    /// Id of a `SavedLoop`
    pub loop_id: String,
    /// Times it is played before the next step
    pub repeats: u32,
}

/// Visible window of the detailed waveform, in seconds of the track.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase", default)]
pub struct ProjectView {
    pub start: f64,
    pub span: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase", default)]
pub struct ProjectLoop {
    pub enabled: bool,
    pub start: Option<f64>,
    pub end: Option<f64>,
    pub lead_in: f64,
    pub gap: f64,
}

impl Default for ProjectLoop {
    fn default() -> Self {
        Self {
            enabled: false,
            start: None,
            end: None,
            lead_in: 0.0,
            gap: 0.0,
        }
    }
}

/// A tempo marker, like those of Reaper: from `time` (a first beat of a bar) on, this tempo and
/// this meter, until the next marker.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct TempoMarker {
    /// Seconds
    pub time: f64,
    /// Quarter notes per minute
    pub bpm: f64,
    pub beats_per_bar: u32,
    pub beat_unit: u32,
    /// Proposed by the tempo analysis and not touched since; a marker the user edits or adds
    /// is theirs, and a new analysis keeps it
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub auto: bool,
}

/// Which staves of the score are drawn.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub enum ScoreStaves {
    Tab,
    Notation,
    Both,
}

/// How the score is laid out: systems one under the other, or one long line.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub enum ScoreLayout {
    Page,
    Horizontal,
}

/// How the view follows the playhead: scrolling all the time, or a screen at a time.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub enum ScoreFollow {
    Continuous,
    Paged,
    Off,
}

/// Where a point of the score falls in the recording: the start of bar `bar` (0-based, as
/// written) on its `occurrence`-th time through (repeats), plus `position` (0..1) of the bar.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct SyncPoint {
    pub bar: u32,
    #[serde(default)]
    pub occurrence: u32,
    #[serde(default)]
    pub position: f64,
    /// Seconds in the recording
    pub time: f64,
}

/// The score linked to a track: the file in the library's `spartiti` folder and how it is shown.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectScore {
    /// Name in the `spartiti` folder (by content)
    pub file: String,
    /// Name of the user's original file, to show
    pub name: String,
    pub kind: crate::scores::ScoreKind,
    /// Indexes of the score's tracks drawn (guitar, bass…); empty = the first
    #[serde(default)]
    pub tracks: Vec<u32>,
    #[serde(default = "ScoreStaves::default_staves")]
    pub staves: ScoreStaves,
    #[serde(default = "ScoreLayout::default_layout")]
    pub layout: ScoreLayout,
    #[serde(default = "ScoreFollow::default_follow")]
    pub follow: ScoreFollow,
    /// Size of the drawing, 1 = normal
    #[serde(default = "one")]
    pub zoom: f64,
    /// Where bars fall in the recording; empty = the score's own tempo from 0 s
    #[serde(default)]
    pub sync: Vec<SyncPoint>,
    /// PDF only: the bars on its pages, in reading order (found once, then as the user fixed
    /// them); empty until found
    #[serde(default)]
    pub pdf_bars: Vec<PdfBar>,
    /// Where the view was scrolled when last shown; `None` in older files
    #[serde(default)]
    pub scroll: Option<ScoreScroll>,
}

/// How far a score view is scrolled, as a share (0..1) of its full height and width, so it
/// comes back to the same place at another panel size.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase", default)]
pub struct ScoreScroll {
    pub top: f64,
    pub left: f64,
}

/// A bar on a page of a PDF score: a box in 0..1 of the page.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct PdfBar {
    /// 0-based page number
    pub page: u32,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

const fn one() -> f64 {
    1.0
}

impl ScoreStaves {
    const fn default_staves() -> Self {
        Self::Both
    }
}

impl ScoreLayout {
    const fn default_layout() -> Self {
        Self::Page
    }
}

impl ScoreFollow {
    const fn default_follow() -> Self {
        Self::Continuous
    }
}

/// Everything remembered about one track. Missing fields take their defaults,
/// so files written by older versions still open.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase", default)]
pub struct Project {
    pub version: u32,
    pub markers: Vec<Marker>,
    pub sections: Vec<Section>,
    #[serde(rename = "loop")]
    pub loop_: ProjectLoop,
    /// Loops saved by name
    pub loops: Vec<SavedLoop>,
    /// Practice playlist: saved loops in order, each played a number of times
    pub playlist: Vec<PlaylistStep>,
    /// Where the sound of a plug-in or device changes (empty in older files)
    pub sound_changes: Vec<SoundChange>,
    /// Seconds: where the playhead was, so reopening the track goes back there
    pub position: f64,
    /// The part of the track the detailed waveform showed (zoom and scroll), so reopening it
    /// finds the same view; `None` in older files and before the first save
    pub view: Option<ProjectView>,
    /// Tempo of the track in beats per minute; `None` until the user sets it
    pub bpm: Option<f64>,
    /// Seconds: a moment on the first beat of a bar, where the beat grid lines up
    pub beat_offset: Option<f64>,
    /// Time signature: beats in a bar (top number) and the note value of a beat (bottom number),
    /// e.g. 7 and 8 for 7/8
    pub beats_per_bar: u32,
    pub beat_unit: u32,
    /// Where tempo and meter change (the fields above repeat its first marker, so a project
    /// still opens in versions that had a single tempo). Empty in older files: their single
    /// tempo is then the map
    pub tempo_map: Vec<TempoMarker>,
    pub speed: f64,
    pub semitones: i32,
    pub cents: i32,
    pub eq: EqSettings,
    pub channels: ChannelMode,
    /// Levels, Mute and Solo of the separated tracks (empty until the song is separated)
    pub stem_mix: Vec<StemChannel>,
    /// Stems from files opened with this track (its own lane first), each with its shift and
    /// its mix; empty when it plays alone
    pub stem_files: Vec<StemFile>,
    /// The linked score (tab, notation or PDF), if any
    pub score: Option<ProjectScore>,
    /// The other scores used with this track, each with its own sync and view, so switching
    /// back to one finds it as it was. The one in `score` is never here
    pub other_scores: Vec<ProjectScore>,
    /// Seconds since 1970: when the parts shared with the other files of the exercise (score,
    /// markers, sections, loops, tempo, practice speed) last changed. Set on saving; what the UI sends is ignored
    pub shared_at: f64,
    /// When the shared parts are a copy from another file of the take: that file's path, and
    /// the seconds its times were moved by. `None` when they were made on this file
    pub shared_from: Option<String>,
    pub shared_delta: f64,
}

impl Default for Project {
    fn default() -> Self {
        Self {
            version: VERSION,
            markers: Vec::new(),
            sections: Vec::new(),
            loop_: ProjectLoop::default(),
            loops: Vec::new(),
            playlist: Vec::new(),
            sound_changes: Vec::new(),
            position: 0.0,
            view: None,
            bpm: None,
            beat_offset: None,
            beats_per_bar: 4,
            beat_unit: 4,
            tempo_map: Vec::new(),
            speed: 1.0,
            semitones: 0,
            cents: 0,
            eq: EqSettings::default(),
            channels: ChannelMode::Stereo,
            stem_mix: Vec::new(),
            stem_files: Vec::new(),
            score: None,
            other_scores: Vec::new(),
            shared_at: 0.0,
            shared_from: None,
            shared_delta: 0.0,
        }
    }
}

/// One separated track in the mixer: which one, its level and its keys.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct StemChannel {
    /// "vocals", "drums", "bass", "guitar", "piano", "other"
    pub name: String,
    /// 0..1
    pub level: f64,
    pub mute: bool,
    pub solo: bool,
}

/// One lane of the stems from files: the file, where it lines up, its level and its keys.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct StemFile {
    pub path: String,
    /// What is heard at `t` of the track is at `t + shift` in this file (0 for the track itself)
    pub shift: f64,
    /// 0..1
    pub level: f64,
    pub mute: bool,
    pub solo: bool,
    /// Lined up from the sound; false: it starts with the track (its head keeps the warning)
    #[serde(default = "lined_up_by_default")]
    pub lined_up: bool,
}

const fn lined_up_by_default() -> bool {
    true
}

/// Seconds since 1970.
pub fn now() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0.0, |d| d.as_secs_f64())
}

/// What identifies a track's content wherever it is: its size and a hash of its first and last
/// 64 KB. Quick even on a large video, and different for any two real recordings.
pub fn fingerprint(track: &Path) -> Option<String> {
    let read = || -> io::Result<String> {
        let mut file = File::open(track)?;
        let size = file.metadata()?.len();
        let mut bytes = Vec::with_capacity(2 * FINGERPRINT_SPAN as usize);
        (&mut file).take(FINGERPRINT_SPAN).read_to_end(&mut bytes)?;
        if size > FINGERPRINT_SPAN {
            file.seek(SeekFrom::Start(
                size.saturating_sub(FINGERPRINT_SPAN).max(FINGERPRINT_SPAN),
            ))?;
            file.take(FINGERPRINT_SPAN).read_to_end(&mut bytes)?;
        }
        Ok(format!("{size:x}-{:016x}", fnv1a(&bytes)))
    };
    read().ok()
}

/// A project read from its JSON, refusing what a newer Looplab wrote.
pub fn parse(json: &str) -> Result<Project, LibraryError> {
    let project: Project = serde_json::from_str(json)?;
    if project.version > VERSION {
        return Err(LibraryError::Invalid(format!(
            "written by a newer Looplab (format {})",
            project.version
        )));
    }
    Ok(project)
}

/// The project saved under exactly this path, if any.
pub fn find(conn: &Connection, track: &str) -> Result<Option<Project>, LibraryError> {
    conn.query_row(
        "SELECT data FROM projects WHERE path_key = ?1",
        [path_key(track)],
        |row| row.get::<_, String>(0),
    )
    .optional()?
    .map(|json| parse(&json))
    .transpose()
}

/// The project of a track that was moved, renamed or copied: one saved with the same content.
/// A moved track takes its project along; a copy gets its own copy of it.
fn find_by_content(conn: &Connection, track: &str) -> Result<Option<Project>, LibraryError> {
    let Some(print) = fingerprint(Path::new(track)) else {
        return Ok(None);
    };
    let mut query = conn.prepare(
        "SELECT path_key, path, data FROM projects WHERE fingerprint = ?1 ORDER BY updated_at DESC",
    )?;
    let found: Vec<(String, String, String)> = query
        .query_map([&print], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
        .collect::<Result<_, _>>()?;
    // Prefer a project whose track is gone: that is the same file, moved
    let Some((old_key, old_path, data)) = found
        .iter()
        .find(|(_, path, _)| !Path::new(path).exists())
        .or(found.first())
        .cloned()
    else {
        return Ok(None);
    };
    let project = parse(&data)?;
    if Path::new(&old_path).exists() {
        insert(conn, track, Some(&print), &data)?;
    } else {
        conn.execute(
            "UPDATE projects SET path_key = ?1, path = ?2 WHERE path_key = ?3",
            params![path_key(track), track, old_key],
        )?;
        // The same file, moved: its old place is no recent file any more (no crossed-out twin)
        crate::recent::remove(conn, &old_path)?;
    }
    Ok(Some(project))
}

/// Writes the project of `track`, replacing the one it had.
pub fn insert(
    conn: &Connection,
    track: &str,
    print: Option<&str>,
    data: &str,
) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO projects (path_key, path, fingerprint, data, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT (path_key) DO UPDATE SET path = excluded.path,
             fingerprint = COALESCE(excluded.fingerprint, projects.fingerprint),
             data = excluded.data, updated_at = excluded.updated_at",
        params![path_key(track), track, print, data, now()],
    )?;
    Ok(())
}

/// The project of a track, or `None` if it has none yet. Looks by path, then for a project file
/// of an older version beside the track (imported once), then by content.
pub fn load(
    conn: &Connection,
    track: &str,
    old_files: &Path,
) -> Result<Option<Project>, LibraryError> {
    if let Some(project) = find(conn, track)? {
        return Ok(Some(project));
    }
    if let Some(project) = crate::legacy::import_beside_track(conn, track, old_files)? {
        return Ok(Some(project));
    }
    find_by_content(conn, track)
}

/// Saves the project of a track. `shared_at` moves on only when a shared part changed.
pub fn save(conn: &Connection, track: &str, project: &Project) -> Result<(), LibraryError> {
    let old = find(conn, track).ok().flatten();
    // Unchanged shared parts keep where they came from; changed ones are this file's own now
    let (shared_at, shared_from, shared_delta) = match &old {
        Some(old) if shared_parts(old) == shared_parts(project) => {
            (old.shared_at, old.shared_from.clone(), old.shared_delta)
        }
        // Changed, even emptied: an edit like any other, the other files of the take follow it
        Some(_) => (now(), None, 0.0),
        None if has_shared(project) => (now(), None, 0.0),
        None => (0.0, None, 0.0),
    };
    store(
        conn,
        track,
        &Project {
            shared_at,
            shared_from,
            shared_delta,
            ..project.clone()
        },
    )
}

/// Writes the project as it is (its `shared_at` included).
pub fn store(conn: &Connection, track: &str, project: &Project) -> Result<(), LibraryError> {
    let project = Project {
        version: VERSION,
        ..project.clone()
    };
    let data = serde_json::to_string(&project)?;
    insert(conn, track, fingerprint(Path::new(track)).as_deref(), &data)?;
    Ok(())
}

/// The parts of a project that hold for every file of the same take, as one comparable value.
fn shared_parts(p: &Project) -> serde_json::Value {
    serde_json::json!([
        p.markers,
        p.sections,
        p.loop_,
        p.loops,
        p.playlist,
        p.bpm,
        p.beat_offset,
        p.beats_per_bar,
        p.beat_unit,
        p.tempo_map,
        p.score,
        p.other_scores,
        p.speed
    ])
}

/// True when the project holds something worth sharing with the other files of the take.
pub fn has_shared(p: &Project) -> bool {
    has_shared_marks(p) || (p.speed - 1.0).abs() > 1e-9
}

/// The shared parts that existed before the speed was shared: score, markers, loops, tempo.
fn has_shared_marks(p: &Project) -> bool {
    p.score.is_some()
        || !p.other_scores.is_empty()
        || !p.markers.is_empty()
        || !p.sections.is_empty()
        || !p.loops.is_empty()
        || !p.tempo_map.is_empty()
}

/// `into` with the shared parts of `from`, every time moved by `delta` seconds (`from`'s file
/// hears things `delta` seconds earlier than `into`'s file).
pub fn take_shared(into: &Project, from: &Project, delta: f64) -> Project {
    let at = |t: f64| (t + delta).max(0.0);
    let mut out = Project {
        markers: from.markers.clone(),
        sections: from.sections.clone(),
        loop_: from.loop_.clone(),
        loops: from.loops.clone(),
        playlist: from.playlist.clone(),
        bpm: from.bpm,
        beat_offset: from.beat_offset.map(at),
        beats_per_bar: from.beats_per_bar,
        beat_unit: from.beat_unit,
        tempo_map: from.tempo_map.clone(),
        score: from.score.clone(),
        other_scores: from.other_scores.clone(),
        speed: from.speed,
        shared_at: from.shared_at,
        shared_delta: delta,
        ..into.clone()
    };
    for m in &mut out.markers {
        m.time = at(m.time);
    }
    for s in &mut out.sections {
        s.start = at(s.start);
        s.end = s.end.map(at);
    }
    out.loop_.start = out.loop_.start.map(at);
    out.loop_.end = out.loop_.end.map(at);
    for l in &mut out.loops {
        l.start = at(l.start);
        l.end = at(l.end);
    }
    for t in &mut out.tempo_map {
        t.time = at(t.time);
    }
    for score in out.score.iter_mut().chain(out.other_scores.iter_mut()) {
        for p in &mut score.sync {
            p.time = at(p.time);
        }
    }
    out
}

/// When a project's shared parts last changed: `shared_at`, or for projects saved before it
/// existed, when the project was saved.
pub fn shared_time(conn: &Connection, track: &str, project: &Project) -> f64 {
    if project.shared_at > 0.0 {
        return project.shared_at;
    }
    // A project saved before `shared_at` counts only for what it shared then: a speed set on
    // it alone must not empty the markers of another file
    if !has_shared_marks(project) {
        return 0.0;
    }
    conn.query_row(
        "SELECT updated_at FROM projects WHERE path_key = ?1",
        [path_key(track)],
        |row| row.get::<_, f64>(0),
    )
    .unwrap_or(0.0)
}

#[cfg(test)]
pub(crate) mod tests {
    use std::fs;
    use std::path::PathBuf;

    use super::*;
    use crate::db::tests::memory;

    /// A fresh folder under the shared cargo target dir (on the Dev Drive, never in C:\ Temp).
    pub(crate) fn temp_dir(name: &str) -> PathBuf {
        let target = std::env::var_os("CARGO_TARGET_DIR").expect("CARGO_TARGET_DIR must be set");
        let dir = PathBuf::from(target)
            .join("tmp")
            .join("looplab-tests")
            .join(name);
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn sample() -> Project {
        Project {
            markers: vec![Marker {
                id: "m1".into(),
                time: 12.5,
                kind: MarkerKind::Beat,
                label: String::new(),
            }],
            sections: vec![Section {
                id: "s1".into(),
                start: 3.0,
                end: Some(9.0),
                name: "Intro".into(),
                color: 2,
                memo: "Pennata alternata".into(),
            }],
            loop_: ProjectLoop {
                enabled: true,
                start: Some(3.0),
                end: Some(9.0),
                lead_in: 1.5,
                gap: 0.0,
            },
            loops: vec![SavedLoop {
                id: "l1".into(),
                name: "Riff".into(),
                start: 3.0,
                end: 9.0,
                memo: String::new(),
            }],
            playlist: vec![PlaylistStep {
                loop_id: "l1".into(),
                repeats: 4,
            }],
            sound_changes: vec![SoundChange {
                id: "c1".into(),
                time: 12.0,
                destination: "d1".into(),
                sound: "s1".into(),
            }],
            position: 42.5,
            view: Some(ProjectView {
                start: 30.0,
                span: 12.5,
            }),
            bpm: Some(96.0),
            beat_offset: Some(0.42),
            beats_per_bar: 7,
            beat_unit: 8,
            speed: 0.75,
            semitones: -2,
            cents: 15,
            ..Project::default()
        }
    }

    fn track(dir: &Path, name: &str, content: &[u8]) -> String {
        let path = dir.join(name);
        fs::write(&path, content).unwrap();
        path.to_string_lossy().into_owned()
    }

    /// A loaded project without the time its shared parts changed (set on saving).
    fn plain(project: Option<Project>) -> Option<Project> {
        project.map(|p| Project {
            shared_at: 0.0,
            ..p
        })
    }

    #[test]
    fn saves_and_loads_by_path_ignoring_case() {
        let dir = temp_dir("project-path");
        let conn = memory();
        let song = track(&dir, "Song.mp3", b"audio");
        save(&conn, &song, &sample()).unwrap();
        let first = find(&conn, &song).unwrap().unwrap().shared_at;
        assert!(first > 0.0, "markers and loops are shared parts");
        // Saving again with only the position changed keeps the time
        let moved = Project {
            position: 1.0,
            ..sample()
        };
        save(&conn, &song, &moved).unwrap();
        assert_eq!(find(&conn, &song).unwrap().unwrap().shared_at, first);
        save(&conn, &song, &sample()).unwrap();
        assert_eq!(plain(load(&conn, &song, &dir).unwrap()), Some(sample()));
        let upper = song.to_uppercase();
        assert_eq!(plain(load(&conn, &upper, &dir).unwrap()), Some(sample()));
    }

    #[test]
    fn an_old_project_with_only_a_speed_shares_nothing() {
        let dir = temp_dir("project-old-speed");
        let conn = memory();
        let song = track(&dir, "Old.mp4", b"video");
        // Saved before `shared_at` existed: only its speed was changed
        let old = Project {
            speed: 0.75,
            ..Project::default()
        };
        store(&conn, &song, &old).unwrap();
        assert_eq!(shared_time(&conn, &song, &old), 0.0);
        // A speed changed now counts
        let changed = Project { speed: 0.5, ..old };
        save(&conn, &song, &changed).unwrap();
        let saved = find(&conn, &song).unwrap().unwrap();
        assert!(shared_time(&conn, &song, &saved) > 0.0);
    }

    #[test]
    fn a_track_without_project_has_none() {
        let dir = temp_dir("project-none");
        let conn = memory();
        let song = track(&dir, "song.mp3", b"nothing saved");
        assert!(load(&conn, &song, &dir).unwrap().is_none());
    }

    #[test]
    fn a_moved_track_takes_its_project_along() {
        let dir = temp_dir("project-moved");
        let conn = memory();
        let old = track(&dir, "old.mp3", &[3u8; 200_000]);
        save(&conn, &old, &sample()).unwrap();
        crate::recent::add(&conn, &old, None).unwrap();
        let new = dir.join("renamed.mp3").to_string_lossy().into_owned();
        fs::rename(&old, &new).unwrap();
        assert_eq!(plain(load(&conn, &new, &dir).unwrap()), Some(sample()));
        let recent: Vec<String> = crate::recent::list(&conn)
            .unwrap()
            .into_iter()
            .map(|file| file.path)
            .collect();
        assert!(
            !recent.contains(&old),
            "no crossed-out twin left in the recent list"
        );
        let rows: i64 = conn
            .query_row("SELECT COUNT(*) FROM projects", [], |r| r.get(0))
            .unwrap();
        assert_eq!(rows, 1, "moved, not copied");
        assert!(find(&conn, &old).unwrap().is_none());
    }

    #[test]
    fn a_copied_track_gets_its_own_copy_of_the_project() {
        let dir = temp_dir("project-copied");
        let conn = memory();
        let first = track(&dir, "a.mp3", b"same take");
        save(&conn, &first, &sample()).unwrap();
        let copy = track(&dir, "b.mp3", b"same take");
        assert_eq!(plain(load(&conn, &copy, &dir).unwrap()), Some(sample()));
        assert_eq!(plain(find(&conn, &first).unwrap()), Some(sample()));
        assert_eq!(plain(find(&conn, &copy).unwrap()), Some(sample()));
    }

    #[test]
    fn reads_older_projects_and_rejects_newer_ones() {
        let old = parse(r#"{ "version": 1, "markers": [] }"#).unwrap();
        assert_eq!(old.speed, 1.0);
        assert!(old.sections.is_empty());
        assert!(matches!(parse("{ not json"), Err(LibraryError::Invalid(_))));
        assert!(matches!(
            parse(r#"{ "version": 99 }"#),
            Err(LibraryError::Invalid(_))
        ));
    }

    #[test]
    fn the_fingerprint_follows_the_content() {
        let dir = temp_dir("project-print");
        let a = track(&dir, "a.wav", &[1u8; 300_000]);
        let b = track(&dir, "b.wav", &[1u8; 300_000]);
        let mut changed = vec![1u8; 300_000];
        changed[299_999] = 2;
        let c = track(&dir, "c.wav", &changed);
        let print = |p: &str| fingerprint(Path::new(p)).unwrap();
        assert_eq!(print(&a), print(&b));
        assert_ne!(print(&a), print(&c));
    }
}
