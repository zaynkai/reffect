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

- Package `@reffect/engine`, single public entry `src/index.ts` (`exports` field). Everything not
  exported there is internal.
- Forbidden inside the engine: React, Next.js, next-intl, Motion, Tailwind, `@reffect/design`, and any
  import that leaves `src/`. Enforced by `pnpm --filter @reffect/engine check:boundaries`.
- `src/core/` must stay DOM-free (the TypeScript config has no DOM lib). Browser-specific code
  (WebCodecs, Canvas, WebGL, Web Audio) will live in `src/host/` and be reached through interfaces.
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

`createHistory`, `commit`, `undo`, `redo`. Undo is by **snapshots** of immutable projects (structural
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

## 9. Media storage

The engine never owns files. `MediaRef` is metadata; the host resolves a `mediaId` to bytes through a
`MediaStore` interface (browser implementation on OPFS / IndexedDB). Thumbnails and optional low-res
proxies are derived data stored by the host, keyed by media id, and always rebuildable.

Frames are transient: decoded on demand from the nearest keyframe, kept in a small cache, and closed
when evicted (an open `VideoFrame` pins decoder memory).

## 10. Errors

Fallible functions return `Result<T>` = `{ ok: true, value } | { ok: false, error: { code, message } }`.
Codes: `not-found`, `invalid-argument`, `duplicate-id`, `kind-mismatch`, `overlap`, `beyond-media`,
`media-in-use`, `invalid-project`, `unsupported-schema`. Messages are for developers; clients map codes
to localized text.

## 11. Saved-project versioning

`schemaVersion` is stored in every project. Rules:

1. Opening a project always goes through `migrateProject`: migrate, then validate.
2. A project from a **newer** schema is refused (`unsupported-schema`), never half-opened.
3. A shipped migration is never edited. Schema changes add a new step `n -> n + 1` and a fixture of a
   real version-`n` project to the tests.

## 12. Tests

Vitest. The pure core is tested in Node (`pnpm --filter @reffect/engine test`). Sandbox spikes graduate
into `src/host/` only together with tests for their pure parts.

## 13. Milestones

| | Scope | State |
|---|---|---|
| M1 | Project model, commands, history, frame planning, migrations, tests | done |
| M2 | Media: demux, decode with frame cache, thumbnails (spike 3 graduates here) | next |
| M3 | Render: compose layers, text, the five effects (Canvas first, WebGL if measurements need it) | |
| M4 | Export: encode, mux, audio mix, watermark layer | |
| M5 | Player: preview loop, audio master clock | |
| M6 | Worker hosting and `capabilities()` | |

## 14. Decisions to confirm

These differ from, or go beyond, the original technical document. Change them now while it is cheap.

1. Integer microseconds instead of fractional seconds.
2. A clip is `start + duration + sourceStart + speed`, replacing `startTime / endTime / trimStart / trimEnd`.
3. Project duration is derived instead of stored.
4. No overlapping clips within a track.
5. Effect clips act as adjustment layers over everything below them.
6. Undo by snapshots instead of inverse commands.
7. Text size is a fraction of the frame height (resolution independent).
