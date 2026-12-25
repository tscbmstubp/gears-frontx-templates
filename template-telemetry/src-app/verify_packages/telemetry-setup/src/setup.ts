/**
 * The shell side of telemetry: creates the client, keeps the shell's shared
 * telemetry value current and receives the reports of microfrontends.
 */
import {
  createTelemetry,
  type TelemetryConfigCommon,
  type TelemetryConnector,
  type TelemetryReportContext,
  type TelemetryService,
} from '@gears-frontx/telemetry';
import {
  ActionHandler,
  ExclusiveMountStrategy,
  ExtensionDomainImplementation,
  ExtensionDomainImplementationFactory,
  type DomainContext,
  type MfeRegistry,
  type MountStrategy,
} from '@gears-frontx/react/mfe';
import { consent } from './consent';
import { REPORT_ACTION, REPORT_CONTEXT_PROPERTY, REPORTS_DOMAIN, reportActionSchema } from './contract';

/**
 * A domain that only answers the report action. The runtime refuses a domain
 * without a mount strategy, so it carries one, and its mount handler refuses
 * every mount: an extension registered here can never be shown.
 */
class ReportsDomain extends ExtensionDomainImplementation {
  private readonly unused: MountStrategy;

  constructor(ctx: DomainContext, receive: (payload: unknown) => void) {
    super();
    this.unused = new ExclusiveMountStrategy(ctx.mounter, {
      create: () => document.createElement('div'),
      destroy: () => undefined,
    });
    ctx.registerHandler(
      ctx.typeSystem.resolveMountExtActionId(),
      ActionHandler.fromFunction(() => Promise.reject(new Error(`${REPORTS_DOMAIN} mounts no extension`))),
    );
    ctx.registerHandler(
      REPORT_ACTION,
      ActionHandler.fromFunction((_type, payload) => {
        receive(payload);
        return Promise.resolve();
      }),
    );
  }
  protected getMountStrategies(): MountStrategy[] {
    return [this.unused];
  }
}

class ReportsDomainFactory extends ExtensionDomainImplementationFactory {
  constructor(private readonly receive: (payload: unknown) => void) {
    super();
  }
  build(ctx: DomainContext): ReportsDomain {
    return new ReportsDomain(ctx, this.receive);
  }
}

export interface TelemetrySetup {
  client: TelemetryService;
  /** Destroys the client and tells microfrontends that reports are no longer taken. */
  stop(): void;
}

/**
 * Call it once the shell registered its base domains: the runtime stores the
 * shared value only on domains registered by then.
 */
export function startTelemetry(registry: MfeRegistry, connectors: readonly TelemetryConnector[]): TelemetrySetup {
  const share = (value: TelemetryReportContext | null): void =>
    registry.updateSharedProperty(REPORT_CONTEXT_PROPERTY, value);

  const common: TelemetryConfigCommon = {
    appName: 'shell',
    appVersion: '0.0.0',
    autocapture: false,
    collector: false,
    // A page is the shell's path plus the screen the screen domain shows: the router keeps the
    // screen in the query, under the screen domain's route key, and no other query parameter counts.
    pageKey: (location) => `${location.pathname}?screen=${new URLSearchParams(location.search).get('screen') ?? ''}`,
    // The client calls this for every client, also one that takes no reports.
    onReportContextChange: (context) => {
      if (client.acceptsReports()) share(context);
    },
  };
  // The two calls differ because the config type ties connectors to consent.
  const client: TelemetryService =
    connectors.length > 0
      ? createTelemetry({ ...common, connectors: [...connectors], consent })
      : createTelemetry(common);

  registry.typeSystem.registerSchema(reportActionSchema);
  registry.registerDomain(
    {
      id: REPORTS_DOMAIN,
      sharedProperties: [],
      actions: [registry.typeSystem.resolveMountExtActionId(), REPORT_ACTION],
      extensionsActions: [],
      defaultActionTimeout: 5000,
      lifecycleStages: [],
      extensionsLifecycleStages: [],
    },
    new ReportsDomainFactory((payload) => client.receiveReport(payload)),
  );

  if (!client.acceptsReports()) share(null);
  client.start();

  return {
    client,
    stop: () => {
      client.destroy();
      share(null);
    },
  };
}
