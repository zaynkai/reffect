import { fail, ok, type Result } from './errors';
import { validateProject } from './validate';
import { SCHEMA_VERSION, type Project } from './types';

/** MIGRATIONS[n] upgrades a project saved as schema n to schema n + 1. */
export type Migrations = Record<number, (raw: Record<string, unknown>) => Record<string, unknown>>;

type Raw = Record<string, unknown>;

/**
 * 1 -> 2: a video clip's `chroma` key becomes the first effect on the clip ("reffect.chroma-key"), so every
 * per-clip effect lives in one list. Parameters are percentages there, as the studio shows them.
 */
function chromaToEffect(raw: Raw): Raw {
  const tracks = Array.isArray(raw.tracks) ? (raw.tracks as Raw[]) : [];
  return {
    ...raw,
    tracks: tracks.map((track) => ({
      ...track,
      clips: (Array.isArray(track.clips) ? (track.clips as Raw[]) : []).map((clip) => {
        if (clip.kind !== 'video') return clip;
        const { chroma, ...rest } = clip;
        const key = chroma as { color?: unknown; similarity?: unknown; smoothness?: unknown } | null | undefined;
        if (!key) return rest;
        const pct = (v: unknown) => Math.round(Number(v) * 1000) / 10;
        const effect = {
          id: `fx-${String(clip.id)}-chroma`,
          effect: 'reffect.chroma-key',
          enabled: true,
          params: { color: key.color, similarity: pct(key.similarity), smoothness: pct(key.smoothness) },
        };
        return { ...rest, effects: [effect, ...(Array.isArray(rest.effects) ? (rest.effects as Raw[]) : [])] };
      }),
    })),
  };
}

export const MIGRATIONS: Migrations = { 1: chromaToEffect };

export function runMigrations(raw: unknown, migrations: Migrations, target: number): Result<Record<string, unknown>> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return fail('invalid-project', 'a project must be an object');
  let doc = raw as Record<string, unknown>;
  let version = doc.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return fail('invalid-project', 'missing or invalid schemaVersion');
  if (version > target) return fail('unsupported-schema', `this project was saved by a newer version (schema ${version}); update Reffect to open it`);
  while (version < target) {
    const step = migrations[version];
    if (!step) return fail('invalid-project', `no migration from schema ${version}`);
    doc = step(doc);
    version += 1;
    doc.schemaVersion = version;
  }
  return ok(doc);
}

/** Loads a stored or imported project: migrates it to the current schema, then validates it. */
export function migrateProject(raw: unknown): Result<Project> {
  const r = runMigrations(raw, MIGRATIONS, SCHEMA_VERSION);
  if (!r.ok) return r;
  const project = r.value as unknown as Project;
  const issues = validateProject(project);
  if (issues.length) return fail('invalid-project', issues.map((i) => `${i.path}: ${i.message}`).join('; '));
  return ok(project);
}
