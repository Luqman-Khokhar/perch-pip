import { Controller } from './content/controller.ts';

/** probe.js and toggle.js, sent by the background worker, reach the controller through this. */
const world = globalThis as { __perch?: Controller };

// The file runs again on every toolbar click, so only the first run may set things up.
world.__perch ??= new Controller();
