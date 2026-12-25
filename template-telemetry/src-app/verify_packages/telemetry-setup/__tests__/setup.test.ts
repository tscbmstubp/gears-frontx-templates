/** The setup against the real registry and type system; the shell's part is written out here. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GtsPlugin, type JSONSchema } from '@gears-frontx/gts-plugin';
import { createFrontX } from '@gears-frontx/react';
import {
  ActionHandler,
  ConcurrentMountStrategy,
  ExtensionDomainImplementation,
  ExtensionDomainImplementationFactory,
  microfrontends,
  type DomainContext,
  type MfeRegistry,
} from '@gears-frontx/react/mfe';
import type { TelemetryConnector } from '@gears-frontx/telemetry';
// The shell's own schema, read as data so a drift from the telemetry client's report context fails here.
import contextSchema from '../../../../src/gts/schemas/telemetry_report_context.v1.json';
import { REPORT_ACTION, REPORT_CONTEXT_PROPERTY, REPORTS_DOMAIN } from '../src/contract';
import { startTelemetry, type TelemetrySetup } from '../src/setup';

const SCREEN_DOMAIN = 'gts.frontx.mfes.ext.domain.v1~test.telemetry.setup.screen.v1';

class SlotDomain extends ExtensionDomainImplementation {
  private readonly strategy: ConcurrentMountStrategy;
  constructor(ctx: DomainContext) {
    super();
    this.strategy = new ConcurrentMountStrategy(ctx.mounter, {
      create: () => document.createElement('div'),
      destroy: () => undefined,
    });
    ctx.registerHandler(
      ctx.typeSystem.resolveMountExtActionId(),
      ActionHandler.fromFunction((_t, p) => this.strategy.mount(p as { subject: string })),
    );
    ctx.registerHandler(
      ctx.typeSystem.resolveUnmountExtActionId(),
      ActionHandler.fromFunction((_t, p) => this.strategy.unmount!(p as { subject: string })),
    );
  }
  protected getMountStrategies() {
    return [this.strategy];
  }
}
class SlotDomainFactory extends ExtensionDomainImplementationFactory {
  build(ctx: DomainContext): SlotDomain {
    return new SlotDomain(ctx);
  }
}

const typeSystem = new GtsPlugin({ isolated: true });
typeSystem.registerSchema(contextSchema as unknown as JSONSchema);
// A runtime builds one app; each test registers its own domains on it and takes them off again.
const registry: MfeRegistry = createFrontX().use(microfrontends({ typeSystem })).build().mfeRegistry!;

const held = () => registry.getDomainProperty(SCREEN_DOMAIN, REPORT_CONTEXT_PROPERTY);
const registerScreen = () =>
  registry.registerDomain(
    {
      id: SCREEN_DOMAIN,
      sharedProperties: [REPORT_CONTEXT_PROPERTY],
      actions: [
        typeSystem.resolveLoadExtActionId(),
        typeSystem.resolveMountExtActionId(),
        typeSystem.resolveUnmountExtActionId(),
      ],
      extensionsActions: [],
      defaultActionTimeout: 5000,
      lifecycleStages: [],
      extensionsLifecycleStages: [],
    },
    new SlotDomainFactory(),
  );

/**
 * What the client needs of a browser and jsdom lacks: without `matchMedia` its `start()` throws,
 * and without the Web Locks API a client with connectors is locked to denied.
 */
function installBrowserApis(): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: (...args: unknown[]) =>
        new Promise((resolve) =>
          setTimeout(() => resolve((args.at(-1) as (lock: unknown) => unknown)({})), 0),
        ),
    },
  });
}

function report(generation: number, entryId = 'frontx.test.mfe', name = 'test.thing_done') {
  registry.executeActionsChain({
    action: {
      type: REPORT_ACTION,
      target: REPORTS_DOMAIN,
      payload: {
        protocol_version: 1,
        namespace: 'test',
        mfe_entry_id: entryId,
        entries: [{ kind: 'declared', name, time_produced: Date.now() + 50, generation, page: null, data: {} }],
      },
    },
  });
}
const settle = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

describe('the telemetry setup on a real registry', () => {
  let setup: TelemetrySetup | undefined;
  let records: Array<Record<string, unknown>>;
  let connector: TelemetryConnector;

  beforeEach(() => {
    installBrowserApis();
    localStorage.clear();
    records = [];
    connector = { onRecord: (record) => void records.push({ ...record }) };
    registerScreen();
    registry.updateSharedProperty(REPORT_CONTEXT_PROPERTY, null);
  });
  afterEach(async () => {
    setup?.stop();
    setup = undefined;
    await registry.unregisterDomain(REPORTS_DOMAIN);
    await registry.unregisterDomain(SCREEN_DOMAIN);
    vi.restoreAllMocks();
  });
  const named = (name: string) => records.filter((record) => record.name === name);

  it('sets the report context at start, the new generation when a reset returns, and null when stopped', () => {
    expect(held()).toBeNull();
    setup = startTelemetry(registry, [connector]);
    const first = held() as { generation: number };
    expect(first).toEqual(setup.client.reportContext());

    setup.client.resetIdentity();
    expect((held() as { generation: number }).generation).not.toBe(first.generation);
    expect(held()).toEqual(setup.client.reportContext());

    setup.stop();
    expect(held()).toBeNull();
  });

  it('receives a report in a domain that mounts nothing, and drops one of an older generation', async () => {
    setup = startTelemetry(registry, [connector]);
    await settle();
    const { generation } = setup.client.reportContext();
    report(generation);
    await settle();
    expect(named('test.thing_done')).toHaveLength(1);
    expect(named('test.thing_done')[0]).toMatchObject({ context_mfe_namespace: 'test' });

    setup.client.resetIdentity();
    report(generation);
    await settle();
    expect(named('test.thing_done')).toHaveLength(1);
  });

  it('refuses a second entry identity under one namespace', async () => {
    setup = startTelemetry(registry, [connector]);
    await settle();
    const { generation } = setup.client.reportContext();
    report(generation, 'frontx.test.mfe.first', 'test.from_first');
    await settle();
    report(generation, 'frontx.test.mfe.second', 'test.from_second');
    await settle();
    expect(named('test.from_first')).toHaveLength(1);
    expect(named('test.from_second')).toHaveLength(0);
  });

  it('with an empty connector place makes no request; the value is null exactly when the client takes no reports', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    setup = startTelemetry(registry, []);
    const { client } = setup;
    // vitest.config.ts chooses the package build; only the production build takes no reports here.
    expect(client.buildKind).toBe(process.env.TELEMETRY_BUILD === 'production' ? 'production' : 'development');
    expect(client.acceptsReports()).toBe(client.buildKind === 'development');
    expect(held()).toEqual(client.acceptsReports() ? client.reportContext() : null);
    client.resetIdentity();
    expect(held()).toEqual(client.acceptsReports() ? client.reportContext() : null);
    client.logEvent('shell_event');
    await settle();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('a domain registered after the start holds no value until the context changes', async () => {
    await registry.unregisterDomain(SCREEN_DOMAIN);
    setup = startTelemetry(registry, [connector]);
    registerScreen();
    expect(held()).toBeUndefined();
    setup.client.resetIdentity();
    expect(held()).toEqual(setup.client.reportContext());
  });
});
