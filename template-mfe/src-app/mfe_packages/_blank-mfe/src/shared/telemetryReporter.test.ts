import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMfeBridgeFixture } from '@frontx-test-utils/createMfeBridgeFixture';
import {
  FRONTX_ACTION_TELEMETRY_REPORT,
  FRONTX_SHARED_PROPERTY_TELEMETRY_REPORT_CONTEXT as CONTEXT,
  FRONTX_TELEMETRY_REPORTS_DOMAIN,
} from '../shellContract';
import { createBlankReporter } from './telemetryReporter';

function wire(value?: unknown) {
  const fixture = createMfeBridgeFixture({
    extDomainId: 'test-domain',
    extensionId: 'test-instance',
    initialProperties: value === undefined ? {} : { [CONTEXT]: value },
  });
  return { ...fixture, reporter: createBlankReporter(fixture.bridge) };
}
const METHODS = ['log', 'info', 'warn', 'error', 'debug', 'trace', 'group', 'groupCollapsed'] as const;

describe('the package reporter wired from the bridge', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['null (a shell without telemetry)', null],
    ['absent (a domain that does not declare it)', undefined],
  ])('sends and prints nothing when the shared value is %s', (_case, value) => {
    const spies = METHODS.map((method) => vi.spyOn(console, method).mockImplementation(() => undefined));
    const { reporter, executeActionsChain } = wire(value);

    reporter.record('blank.home_viewed', { language: 'en' });
    reporter.recordAction('home.refresh', 'primary');
    reporter.flush();
    reporter.dispose();

    expect(executeActionsChain).not.toHaveBeenCalled();
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it('stamps each record with the value held when it is made and hands over synchronously on flush', () => {
    const { reporter, executeActionsChain, setProperty } = wire({ generation: 3, page: 'a' });

    reporter.record('blank.home_viewed', { language: 'en' });
    setProperty(CONTEXT, { generation: 3, page: 'b' });
    reporter.recordAction('home.refresh', 'primary');
    expect(executeActionsChain).not.toHaveBeenCalled();
    reporter.flush();

    expect(executeActionsChain).toHaveBeenCalledTimes(1);
    const { action } = executeActionsChain.mock.calls[0][0];
    expect(action).toMatchObject({ type: FRONTX_ACTION_TELEMETRY_REPORT, target: FRONTX_TELEMETRY_REPORTS_DOMAIN });
    expect((action.payload as { entries: unknown[] }).entries).toMatchObject([
      { name: 'blank.home_viewed', generation: 3, page: 'a' },
      { name: 'frontx.action_performed', generation: 3, page: 'b' },
    ]);
  });

  it('stops sending once the shell sets null', () => {
    const { reporter, executeActionsChain, setProperty } = wire({ generation: 1, page: null });
    setProperty(CONTEXT, null);
    reporter.record('blank.home_viewed', { language: 'en' });
    reporter.flush();
    expect(executeActionsChain).not.toHaveBeenCalled();
  });
});
