# Window dependency cleanup

This change keeps the existing window behavior and limits the refactor to two responsibilities.

## Circular dependency removed

Previously, `index.js` imported the window-manager functions while `windowManager.js`
imported the main window and three theme values back from `index.js`.

Now `index.js` creates one window manager and supplies two callbacks:
`getMainWindow` and `getThemePreferences`. The manager reads those callbacks when
needed, so it sees current themes and the current main window rather than a startup
snapshot. Its child-window registry and child-ready listener belong to that manager.
It no longer imports or initializes the application entrypoint.

## Duplicated responsibilities consolidated

Main, recovery, startup and child windows each implemented the choice between a
development server URL and a packaged renderer HTML file. IPC authorization also
resolved those renderer locations separately. That meant future path changes had
to be made in several places, with a risk that a loaded document and its allowed
IPC document would differ.

`rendererLocation.js` now owns that decision. All four window creation paths use
`loadWindowRenderer`; IPC registration uses the same `rendererEntryUrl` resolver.
Packaged windows still use `loadFile`, and development windows still use `loadURL`.
Child-window role selection is also calculated once and reused for both preload
arguments and IPC registration.

Main/recovery readiness, splash painting, child data delivery, window sizes,
independent versus modal relationships, navigation restrictions, theme broadcasts,
and minimize/restore behavior remain with their existing owners. No database schema
or migration changes are included.

## Manual checks in the dev app

- Restart the dev app. Check splash-to-player startup and the usual player/list window modes.
- Open the tag editor from a track selection. Check its selected files and placement.
- Open cover search from Covers and artwork search from the tag editor. Check their
  normal independent/modal behavior and placement.
- Minimize the editor, then open it again from the app. It should restore the same
  window and update its selection. Close and reopen it as well.
- Change the main/editor theme with the editor open. Check the live update and close
  and reopen the editor to check its initial theme.
- Return to the main window after closing a child and check that its controls still
  recognize that the child has closed.

`npm test` covers window readiness/data delivery, live context callbacks, bounds,
window presentation, startup cancellation, IPC permissions, renderer locations and
in-memory main-process compilation. `npm run test:ui` checks the existing renderer
fixtures. Native Linux window behavior and a packaged release launch remain separate
validation; no build is needed for these dev checks.
