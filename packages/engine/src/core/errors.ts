export type ErrorCode =
  | 'not-found'
  | 'invalid-argument'
  | 'duplicate-id'
  | 'kind-mismatch'
  | 'overlap'
  | 'beyond-media'
  | 'media-in-use'
  | 'invalid-project'
  | 'unsupported-schema'
  | 'media-unreadable'
  | 'media-unsupported';

export interface EngineError {
  code: ErrorCode;
  message: string;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: EngineError };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = (code: ErrorCode, message: string): Result<never> => ({ ok: false, error: { code, message } });
