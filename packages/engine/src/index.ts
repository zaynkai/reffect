// The engine's only public entry. Anything not exported here is internal.
export * from './core/time';
export * from './core/types';
export * from './core/errors';
export { createProject } from './core/project';
export { applyCommand, type Command, type ClipPatch } from './core/commands';
export { createHistory, commit, commitAll, undo, redo, canUndo, canRedo, type History } from './core/history';
export { findClip, type ClipLocation } from './core/queries';
export { snapSpan, type SnapHit } from './core/snap';
export { containScale, keepSizesOnResize } from './core/canvas';
export { planFrame, planAudio, projectDuration, clipEnd, type FramePlan, type Layer, type AudioSegment } from './core/timeline';
export { validateProject, type Issue } from './core/validate';
export { migrateProject, runMigrations, MIGRATIONS, type Migrations } from './core/migrate';
export * from './effects';
