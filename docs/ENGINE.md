# Reffect engine: contract (draft 0.1)

The engine is the product. The studio (and later the mobile app, the desktop app and the public API)
are clients that drive it. This document is the contract between them. When code and this file
disagree, fix one of them in the same commit.

## 1. Principles

1. **Non-destructive.** A project is a small JSON document describing edits. Source media is never
   modified or copied into frames. Frames exist only transiently, while a frame is being produced.
2. **Pure core.** Project model, commands, history and frame planning are pure functions of their
   inputs. No DOM, no I/O, no randomness, no clock. They run in Node, workers and tests.
3. **One render path.** `planFrame(project, time)` describes a frame as data. Preview and export both
   render that plan, so what you see is what you export.
4. **The engine owns the project; the UI owns UI state.** Selection, zoom, panel layout and similar
   state live in the studio. The project, its history and everything derived from it live here.
5. **Async from the start.** The public runtime API is asynchronous and message-shaped, so the engine
   can move into a Web Worker without changing any client.

## 2. Boundaries

- Package `@reffect/engine` with three public entries (the `exports` field). Everything not exported
  from them is internal:
  - `@reffect/engine`: the pure core (project, commands, history, frame planning, migrations).
  - `@reffect/engine/media`: media logic with no DOM (demux, seek planning, frame cache, frame provider).
  - `@reffect/engine/host`: browser-only code (WebCodecs decoder, sequential decode, thumbnails).
- Forbidden inside the engine: React, Next.js, next-intl, Motion, Tailwind, `@reffect/design`, and any
  import that leaves `src/`. Enforced by `pnpm --filter @reffect/engine check:boundaries`.
- `src/core/` and `src/media/` must stay DOM-free (their TypeScript config has no DOM lib). Browser
  code (WebCodecs, Canvas, WebGL, Web Audio) lives in `src/host/` and is reached through interfaces
  such as `DecoderPort`, so the logic around it is tested in Node with fakes.
- Versioning: the package follows semver. It is published only when a consumer outside this repo exists.

## 3. Time

All times are **integer microseconds** (`Us`), the unit WebCodecs uses for timestamps.
Helpers: `seconds()`, `toSeconds()`, `snapToFrame()`, `frameTime()`. Fractions of a microsecond never
enter the model, so there is no floating-point drift on long timelines.

## 4. Project schema (version 1)

```
Project { schemaVersion, id, name, settings{width,height,fps}, media{id -> MediaRef}, tracks[] }
Track   { id, kind: video|audio|text|effect, clips[], muted, hidden }      index 0 = bottom layer
Clip    { id, start, duration, ...kind fields }                           occupies [start, start+duration)
```

| Clip kind | Extra fields |
|---|---|
| video | `mediaId`, `sourceStart`, `speed`, `volume`, `transform` |
| audio | `mediaId`, `sourceStart`, `speed`, `volume` |
| text | `text`, `style`, `transform` |
| effect | `effect` (zoom-in, rgb-split, shake, flash, fade), `intensity` |

Rules enforced by commands and by `validateProject`:

- Clips on a track are sorted and **never overlap** (touching is fine). Overlap means another track.
- A clip's kind must match its track's kind.
- A media clip's source range must exist: `sourceStart >= 0` and
  `sourceStart + duration * speed <= media.durationUs`.
- All times are integers; `duration > 0`; `speed > 0`.
- An **effect clip is an adjustment layer**: it applies to the composite of every track below it for
  the clip's duration.
- Project duration is **derived** (end of the last clip), not stored.

## 5. Commands

Every edit is a command, applied with `applyCommand(project, command): Result<Project>`. Commands carry
all the ids they need (`newClipId` for splits), so applying one is deterministic. Failures return an
error and never partially apply.

`setSettings`, `addMedia`, `removeMedia`, `addTrack`, `removeTrack`, `addClip`, `removeClip`,
`moveClip`, `trimClip`, `splitClip`, `updateClip`.

- `trimClip` moves one edge to a timeline time. Trimming the start advances `sourceStart` by
  `delta * speed`; extending it earlier needs source media before the clip.
- `splitClip` creates a second clip starting at the split point, with `sourceStart` advanced
  accordingly.
- `updateClip` accepts a patch (`speed`, `volume`, `transform`, `text`, `style`, `effect`,
  `intensity`) and rejects fields that do not apply to the clip's kind.

## 6. History

`createHistory`, `commit`, `commitAll`, `undo`, `redo`. `commitAll` applies several commands as ONE undo step, all or nothing (importing a video is three commands: register the media, create the track, add the clip). Undo is by **snapshots** of immutable projects (structural
sharing keeps them cheap), capped at 100 by default. A failed command leaves history unchanged; a new
edit clears the redo stack.

## 7. Frame planning

`planFrame(project, t)` returns `{ time, width, height, layers[] }`, bottom to top. Each layer is a
video, text or effect layer; an effect layer applies to every layer before it. Source time for a video
layer is `sourceStart + (t - start) * speed`. Hidden tracks are skipped. Audio is planned separately.

## 8. Runtime API (planned, not implemented yet)

```ts
const engine = await createEngine({ host });          // host supplies canvas, media store, audio output

engine.capabilities();                                // supported codecs, hardware acceleration, limits
await engine.project.load(json);                      // migrates, then validates
await engine.dispatch(command);                       // returns a Result; emits 'project' on success
await engine.undo(); await engine.redo();

await engine.player.seek(t); engine.player.play();   // preview renders planFrame() to the host canvas
const out = await engine.export(options, onProgress); // sequential decode -> render -> encode -> mux

engine.on('project' | 'frame' | 'progress' | 'error', listener);
```

Threading: the core is worker-ready. The first implementation runs on the main thread behind this same
interface; it moves to a worker when measurements show it is needed.
Audio: Web Audio's `AudioContext` exists only on the main thread, so the engine decodes and mixes
audio, while actual playback and the audio master clock go through a small main-thread host adapter.

## 9. Media

**Storage.** The engine never owns files. `MediaRef` is metadata; the host resolves a `mediaId` to bytes
through a `MediaStore` interface (browser implementation on OPFS / IndexedDB, not built yet). Thumbnails
and optional low-res proxies are derived data stored by the host, always rebuildable.

**Demux** (`demuxVideo`). Reads the first video track of an MP4/MOV into samples in decode order, with
integer-microsecond timestamps shifted so the first frame is at 0, key-frame flags, the codec string,
the codec configuration record and the **rotation**. Phones record portrait video as landscape frames
plus a rotation matrix and decoders do not apply it, so the engine reports `rotation` (clockwise
degrees to turn the picture upright) and `displaySize()`. Whoever draws a frame applies the rotation
(`drawUpright` does).

**Seek index.** `presentationAt(t)` finds the frame shown at time t (the last frame at or before it).
`planRun` decides what to decode for a frame: from the key frame at or before it, forward in decode
order, so B-frame references are always available.

**Two access paths:**

| Path | Used for | How |
|---|---|---|
| `FrameProvider.getFrame(t)` | scrubbing, paused frame | decode from the GOP's key frame, flush, keep the target and a few following frames in a small LRU cache; requests run one at a time |
| `decodeStream({ fromUs, toUs })` | export, playback, thumbnails | one continuous decode in presentation order with backpressure |

**Frame ownership.** Frames are transient. An open `VideoFrame` pins decoder memory, so unwanted
frames are closed the moment the decoder outputs them. `getFrame` returns a frame **borrowed** from the
cache: draw it at once and never close it. Frames from `decodeStream` belong to the caller, who must
close each one.

**Known gaps (planned):** audio tracks; MP4 edit lists (a start offset is normalized, but cuts are not
applied); mirrored (flipped) video; the whole file is read into memory (fine for phone clips, wrong for
long footage: the host will stream from a `File`/OPFS later); HEVC on systems where the browser cannot
decode it (reported as `media-unsupported`, a proxy or an ffmpeg.wasm fallback comes later); no
low-resolution proxies yet.

## 10. Errors

Fallible functions return `Result<T>` = `{ ok: true, value } | { ok: false, error: { code, message } }`.
Codes: `not-found`, `invalid-argument`, `duplicate-id`, `kind-mismatch`, `overlap`, `beyond-media`,
`media-in-use`, `invalid-project`, `unsupported-schema`, `media-unreadable`, `media-unsupported`. Messages are for developers; clients map codes
to localized text.

## 11. Saved-project versioning

`schemaVersion` is stored in every project. Rules:

1. Opening a project always goes through `migrateProject`: migrate, then validate.
2. A project from a **newer** schema is refused (`unsupported-schema`), never half-opened.
3. A shipped migration is never edited. Schema changes add a new step `n -> n + 1` and a fixture of a
   real version-`n` project to the tests.

## 12. Tests

Vitest. The pure core is tested in Node (`pnpm --filter @reffect/engine test`). Sandbox spikes graduate
into the engine only together with tests for their pure parts. Browser code is verified in a real
headless Chromium with fixtures whose frame number is encoded in the picture, so a decoded frame can be
identified exactly; `sandbox/media-check` runs the same ideas on your own videos.

## 13. Milestones

| | Scope | State |
|---|---|---|
| M1 | Project model, commands, history, frame planning, migrations, tests | done |
| M2 | Media: demux, random-access frame provider with cache, sequential decode, thumbnails, rotation | done |
| M3 | Render: compose layers, text, the five effects (Canvas first, WebGL if measurements need it) | next |
| M4 | Export: encode, mux, audio mix, watermark layer | |
| M5 | Player: preview loop, audio master clock | |
| M6 | Worker hosting and `capabilities()` | |

## 14. Clients

The studio (`apps/studio`, Next.js, client-only) is the first client. How it uses the engine:

- A Zustand store holds the engine's `History` (the project and its undo stack) plus UI state
  (playhead, selection, zoom). Every edit is a command through `commitAll`; a refused command shows the
  engine's message and changes nothing.
- Opened media (`VideoSource`) live next to the project, not inside it: they are re-opened from storage
  when a project loads.
- The preview calls `planFrame` and draws the result. Today it draws video layers only
  (`renderPlan` in the studio); milestone M3 replaces it with the engine's renderer.
- Playback today is a stopgap: the wall clock drives the playhead (silent), frames come from
  `FrameProvider` with a larger prefetch window, and the preview skips frames instead of queueing
  them. The player (milestone M5) replaces it with continuous decode and an audio master clock.
- Timeline interactions (scrub, move, trim, split) all end in engine commands, so every rule
  (no overlap, source range, kinds) is enforced in one place.
- Rule learned the hard way: a store selector must return a stable reference. A selector that builds a
  new array on every call re-renders forever.

## 15. Decisions to confirm

These differ from, or go beyond, the original technical document. Change them now while it is cheap.

1. Integer microseconds instead of fractional seconds.
2. A clip is `start + duration + sourceStart + speed`, replacing `startTime / endTime / trimStart / trimEnd`.
3. Project duration is derived instead of stored.
4. No overlapping clips within a track.
5. Effect clips act as adjustment layers over everything below them.
6. Undo by snapshots instead of inverse commands.
7. Text size is a fraction of the frame height (resolution independent).
