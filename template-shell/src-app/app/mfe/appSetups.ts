import type { FrontXApp } from '@gears-frontx/react';

/** What an added template runs with the application. */
export type AppSetup = (app: FrontXApp) => void;

/** The module shape of a package's `src/app-setup.ts`. */
export interface AppSetupModule {
  default: AppSetup;
}

let offered: Record<string, AppSetupModule> = {};

/** Keeps the setups found at build time until the MFE bootstrap runs them. */
export function offerAppSetups(modules: Record<string, AppSetupModule>): void {
  offered = modules;
}

/**
 * Runs the offered setups. The MFE bootstrap calls it after it registered the
 * domains and their initial shared properties and before any extension is
 * registered. A setup that throws is logged and never stops the shell.
 */
export function runAppSetups(app: FrontXApp): void {
  for (const [path, module] of Object.entries(offered)) {
    try {
      module.default(app);
    } catch (error) {
      console.error(`[app-setup] ${path} failed:`, error);
    }
  }
}
