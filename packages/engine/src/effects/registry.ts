import { validateDefinition, type EffectDefinition } from './definition';

/**
 * The effects that can be used right now: the ones that ship with the app plus any loaded later (a pack from a
 * CDN, a creator's file). Definitions are looked up by id; a project that names an unknown one keeps it and
 * draws without it.
 */
export class EffectRegistry {
  private defs = new Map<string, EffectDefinition>();
  private listeners = new Set<() => void>();
  private rev = 0;

  /** Adds a definition from a trusted source (the shipped catalogue) after checking it. Throws if it is invalid. */
  registerBuiltin(raw: unknown): void {
    const r = validateDefinition(raw, { allowBuiltin: true });
    if (!r.ok) throw new Error(r.error.message);
    this.put(r.value);
  }

  /** Adds a definition from anywhere else. Returns the error text, or null when it was added. A newer version replaces an older one. */
  register(raw: unknown): string | null {
    const r = validateDefinition(raw);
    if (!r.ok) return r.error.message;
    const have = this.defs.get(r.value.id);
    if (have && compareVersions(have.version, r.value.version) > 0) return null; // keep the newer one
    this.put(r.value);
    return null;
  }

  get(id: string): EffectDefinition | undefined { return this.defs.get(id); }
  list(): EffectDefinition[] { return [...this.defs.values()]; }
  /** Changes whenever a definition is added: for useSyncExternalStore. */
  get revision(): number { return this.rev; }
  subscribe = (fn: () => void): (() => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };

  private put(def: EffectDefinition): void {
    this.defs.set(def.id, def);
    this.rev++;
    for (const l of [...this.listeners]) l();
  }
}

export function compareVersions(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}
