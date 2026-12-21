import { SCHEMA_TOO_NEW, MIGRATION_FAILED } from './catalogMigrations.js';

export function catalogStartupFailure(error) {
  return {
    ok: false,
    error: error.message || String(error),
    ...([SCHEMA_TOO_NEW, MIGRATION_FAILED].includes(error.code)
      ? { code: error.code, repairable: false }
      : {})
  };
}
