/**
 * This package's telemetry reporter, wired from the bridge alone.
 *
 * The one shared telemetry value gives both of the reporter's inputs: whether
 * the shell accepts reports (the value is a report context) and the context
 * stamped on each record. In a shell without telemetry the value is null, or
 * absent in a domain that does not declare it, and nothing is sent.
 */
import type { ChildMfeBridge } from '@gears-frontx/react/mfe';
import {
  createTelemetryReporter,
  type TelemetryReportContext,
  type TelemetryReporter,
} from '@gears-frontx/telemetry/reporter';
import {
  FRONTX_ACTION_TELEMETRY_REPORT,
  FRONTX_SHARED_PROPERTY_TELEMETRY_REPORT_CONTEXT,
  FRONTX_TELEMETRY_REPORTS_DOMAIN,
} from '../shellContract';

/** The events this package declares. The first segment is the package's namespace. */
export type BlankEvents = {
  'blank.home_viewed': { language: string };
  'blank.home_left': { reason: string };
};

export type BlankReporter = TelemetryReporter<BlankEvents>;

/** One identity for the package, whichever of its entries reports. */
const REPORTING_ENTRY_ID = 'frontx.blank.mfe';

function isReportContext(value: unknown): value is TelemetryReportContext {
  return typeof value === 'object' && value !== null && 'generation' in value;
}

export function createBlankReporter(bridge: ChildMfeBridge): BlankReporter {
  const held = (): unknown => bridge.getProperty(FRONTX_SHARED_PROPERTY_TELEMETRY_REPORT_CONTEXT)?.value;

  return createTelemetryReporter<BlankEvents>({
    namespace: 'blank',
    entryId: REPORTING_ENTRY_ID,
    // With null or no value the reporter reads no generation and drops the record.
    reportContext: () => held() as TelemetryReportContext,
    acceptsReportsSource: (listener) => {
      let last: boolean | undefined;
      // Only a changed answer goes on: the reporter hands over its batch at every yes.
      const tell = (value: unknown): void => {
        const answer = isReportContext(value);
        if (answer === last) return;
        last = answer;
        listener(answer);
      };
      const stop = bridge.subscribeToProperty(FRONTX_SHARED_PROPERTY_TELEMETRY_REPORT_CONTEXT, (property) =>
        tell(property.value),
      );
      tell(held());
      return stop;
    },
    send: (payload) =>
      bridge.executeActionsChain({
        action: { type: FRONTX_ACTION_TELEMETRY_REPORT, target: FRONTX_TELEMETRY_REPORTS_DOMAIN, payload },
      }),
  });
}
