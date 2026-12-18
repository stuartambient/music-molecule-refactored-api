import { launchFiles } from './fileActivation.js';
export const DEV_RESTART_EXIT_CODE = 42;

// Relaunch is armed only after guards pass and scheduled only once shutdown succeeds.
export function createApplicationRestart({ app, development, getBlockReason }) {
  let requested = false;
  return () => {
    if (requested) return { ok: false, message: 'Music Molecule is already restarting.' };
    const message = getBlockReason();
    if (message) return { ok: false, message };
    requested = true;
    app.once('will-quit', () => {
      if (development) app.exit(DEV_RESTART_EXIT_CODE);
      else
        app.relaunch({
          args: process.argv
            .slice(1)
            .filter(
              (argument) =>
                argument !== '--mm-explorer-append' &&
                !launchFiles(['app', argument], process.cwd(), true).length
            )
        });
    });
    app.quit();
    return { ok: true };
  };
}
