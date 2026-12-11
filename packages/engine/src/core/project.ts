import { SCHEMA_VERSION, type Id, type Project, type Settings } from './types';

export function createProject(init: { id: Id; name: string; settings?: Partial<Settings> }): Project {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: init.id,
    name: init.name,
    settings: { width: 1080, height: 1920, fps: 30, ...init.settings },
    media: {},
    tracks: [],
  };
}
