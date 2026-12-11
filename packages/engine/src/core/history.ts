import { applyCommand, type Command } from './commands';
import type { Result } from './errors';
import { ok } from './errors';
import type { Project } from './types';

/**
 * Undo/redo by snapshots. Projects are immutable and updates share structure, so keeping
 * past versions is cheap and far simpler than computing inverse commands.
 */
export interface History {
  readonly past: readonly Project[];
  readonly present: Project;
  readonly future: readonly Project[];
  readonly limit: number;
}

export const createHistory = (present: Project, limit = 100): History => ({ past: [], present, future: [], limit });

export function commit(h: History, cmd: Command): Result<History> {
  const r = applyCommand(h.present, cmd);
  if (!r.ok) return r;
  if (r.value === h.present) return ok(h);
  const past = [...h.past, h.present].slice(-h.limit);
  return ok({ ...h, past, present: r.value, future: [] });
}

export const canUndo = (h: History) => h.past.length > 0;
export const canRedo = (h: History) => h.future.length > 0;

export function undo(h: History): History {
  const prev = h.past[h.past.length - 1];
  if (!prev) return h;
  return { ...h, past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] };
}

export function redo(h: History): History {
  const next = h.future[0];
  if (!next) return h;
  return { ...h, past: [...h.past, h.present], present: next, future: h.future.slice(1) };
}
