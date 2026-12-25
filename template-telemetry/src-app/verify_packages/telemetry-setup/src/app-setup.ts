/** What the shell runs with the application (the shell's `app/mfe/appSetups.ts` finds this file). */
import type { FrontXApp } from '@gears-frontx/react';
import { connectors } from './connectors';
import { startTelemetry, type TelemetrySetup } from './setup';

/** Spike only: the setup, reachable from the browser test. */
const page = globalThis as { __telemetrySetup?: TelemetrySetup };

export default function setUpTelemetry(app: FrontXApp): void {
  if (!app.mfeRegistry) return;
  page.__telemetrySetup = startTelemetry(app.mfeRegistry, connectors);
}
