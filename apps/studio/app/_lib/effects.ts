'use client';

import { createBuiltinRegistry, EffectRegistry } from '@reffect/engine';
import { useSyncExternalStore } from 'react';

/**
 * Every effect that can be used in this session: the shipped catalogue now, and later whatever is loaded from a
 * CDN or a creator's file with `effects.register(json)`. The project only stores an effect's id and settings.
 */
export const effects = createBuiltinRegistry(new EffectRegistry());

/** The registry, re-rendering the component whenever a definition is added. */
export function useEffects(): EffectRegistry {
  useSyncExternalStore(effects.subscribe, () => effects.revision, () => effects.revision);
  return effects;
}
