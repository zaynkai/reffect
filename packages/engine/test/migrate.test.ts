import { describe, expect, it } from 'vitest';
import { migrateProject, runMigrations, validateProject, type Project } from '../src';
import { basic } from './helpers';

describe('migrateProject', () => {
  it('loads a current project, including after a JSON round trip', () => {
    const r = migrateProject(JSON.parse(JSON.stringify(basic())));
    expect(r.ok).toBe(true);
  });

  it('rejects junk and missing versions', () => {
    for (const bad of [null, 5, [], {}, { schemaVersion: 'x' }, { schemaVersion: 0 }]) {
      const r = migrateProject(bad);
      expect(r.ok === false && r.error.code).toBe('invalid-project');
    }
  });

  it('refuses projects saved by a newer version instead of corrupting them', () => {
    const r = migrateProject({ ...basic(), schemaVersion: 99 });
    expect(r.ok === false && r.error.code).toBe('unsupported-schema');
  });

  it('reports structural problems in stored projects', () => {
    const p = basic();
    const broken = { ...p, tracks: [{ ...p.tracks[0]!, clips: [...p.tracks[0]!.clips, { ...p.tracks[0]!.clips[0]!, id: 'dup' }] }] };
    const r = migrateProject(broken);
    expect(r.ok === false && r.error.message).toMatch(/overlaps/);
  });
});

describe('runMigrations', () => {
  it('applies steps in order up to the target version', () => {
    const steps = {
      1: (d: Record<string, unknown>) => ({ ...d, name: String(d.name).toUpperCase() }),
      2: (d: Record<string, unknown>) => ({ ...d, extra: true }),
    };
    const r = runMigrations({ schemaVersion: 1, name: 'abc' }, steps, 3);
    expect(r).toEqual({ ok: true, value: { schemaVersion: 3, name: 'ABC', extra: true } });
  });

  it('fails clearly when a step is missing', () => {
    const r = runMigrations({ schemaVersion: 1 }, {}, 2);
    expect(r.ok === false && r.error.message).toMatch(/no migration from schema 1/);
  });
});

describe('validateProject', () => {
  it('accepts a valid project and flags duplicate track ids', () => {
    const p: Project = basic();
    expect(validateProject(p)).toEqual([]);
    const dup = { ...p, tracks: [...p.tracks, p.tracks[0]!] };
    expect(validateProject(dup).some((i) => /duplicate track id/.test(i.message))).toBe(true);
  });
});
