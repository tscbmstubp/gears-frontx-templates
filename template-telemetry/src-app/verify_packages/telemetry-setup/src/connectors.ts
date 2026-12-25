/**
 * The one place where the project supplies its connectors. An empty list means
 * telemetry sends nothing. The spike's connector keeps the records in memory.
 */
import type { TelemetryConnector } from '@gears-frontx/telemetry';

/** Spike only: the records, reachable from the browser test. */
const page = globalThis as { __telemetryRecords?: Array<Record<string, unknown>> };

const collecting: TelemetryConnector = {
  onRecord: (record) => {
    (page.__telemetryRecords ??= []).push({ ...record });
  },
};

export const connectors: readonly TelemetryConnector[] = [collecting];
