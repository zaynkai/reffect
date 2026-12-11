import { fail, ok, type Result } from './errors';
import { validateProject } from './validate';
import { SCHEMA_VERSION, type Project } from './types';

/** MIGRATIONS[n] upgrades a project saved as schema n to schema n + 1. */
export type Migrations = Record<number, (raw: Record<string, unknown>) => Record<string, unknown>>;

// Schema 1 is the baseline. The first schema change adds `1: (raw) => ({ ...raw, schemaVersion: 2 })` here.
export const MIGRATIONS: Migrations = {};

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
