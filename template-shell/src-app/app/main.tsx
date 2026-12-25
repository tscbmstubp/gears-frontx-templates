/// <reference types="vite/client" />
import { StrictMode, useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { FrontXProvider, apiRegistry, createFrontX, presets } from '@gears-frontx/react';
import { microfrontends, MfeHandlerMF, TransientRetryErrorsHandlingStrategy } from '@gears-frontx/react/mfe';
import { gtsPlugin } from '@gears-frontx/gts-plugin';
import {
  themeSchema,
  languageCodeSchema,
  languageSchema,
  screenLabelsSchema,
  telemetryReportContextSchema,
  FRONTX_MFE_ENTRY_MF,
  FRONTX_MFE_MANIFEST_MF,
} from '../../src/index';
import { Toaster } from '@/app/components/ui/sonner';
import { layout } from '@/app/layout/state';
import { AccountsApiService } from '@/app/api';
import { devAuthPlugins, wireDevSignInTriggers } from '@/app/auth/devAuth';
import '@gears-frontx/ui-kit/theme.css'; // UI-kit design tokens (imported exactly once, at the app entry)
import './font.css'; // Registers Inter, the face the kit's --font-sans and --font-heading name first
import './globals.css'; // Global styles with CSS variables
import '@gears-frontx/ui-kit/utilities.css'; // ui-kit global utility classes in the host document, where MFE shadow roots adopt them (ThemeAwareReactLifecycle). The host's own ui-kit components are styled by the build: each one's stylesheet is imported where the host imports the component (vite-plugin-shell), so the host document carries the kit CSS of the components the host uses; screens get their kit CSS through their manifest. Must come after globals.css so these rules beat the base reset there on specificity ties.
import '@/app/events/bootstrapEvents'; // Register app-level events (type augmentation)
import '@/app/i18n/shellTranslations'; // Register the shell namespace's translation loader before the first render
import { applyPersistedLanguage } from '@/app/i18n/languagePersistence'; // Restore the remembered language before the first render
import { registerBootstrapEffects } from '@/app/effects/bootstrapEffects'; // Register app-level effects
import App from './App';
import { dismissBootFallback, revealBootFallback } from './bootFallback';
import { loadStudioOverlay } from './studioOverlay';

/**
 * Whether the app's first commit has happened. `createRoot(...).render()`
 * only schedules that commit, so between the render call and it there is a
 * window in which the page still shows the boot fallback and the app has not
 * taken over: a component that throws in its first render lands in that
 * window, and it is reported through the window `error` event (react-dom 19:
 * the default `onUncaughtError`), not through the render promise. Once the
 * commit happened, the fallback is dismissed for good and an error belongs
 * to the running app, whose own cards report it.
 */
let appCommitted = false;

/**
 * The thin wrapper around the app that marks the first commit and dismisses
 * the page's boot fallback (`index.html`). The dismissal lives in this effect
 * and not after the `render()` call: the call returns before the first
 * commit, so a dismissal there would clear the fallback before a first
 * render that throws ever had the chance to reveal it, and the visitor would
 * be left a blank page. An app that never commits never runs this effect,
 * which is the point.
 */
function BootFallbackGate({ children }: { children: ReactNode }) {
  useEffect(() => {
    appCommitted = true;
    dismissBootFallback();
  }, []);
  return <>{children}</>;
}

// Import all themes
import { DEFAULT_THEME_ID, defaultTheme } from '@/app/themes/default';
import { darkTheme } from '@/app/themes/dark';
import { lightTheme } from '@/app/themes/light';
import { draculaTheme } from '@/app/themes/dracula';
import { draculaLargeTheme } from '@/app/themes/dracula-large';
import { applyPersistedTheme } from '@/app/themes/themePersistence';
import { publishThemeAndLanguage } from '@/app/mfe/sharedProperties';
import { provideManifest } from '@/app/mfe/bootstrap'; // Serves the manifest of an entry the first time it loads
import { offerAppSetups, type AppSetupModule } from '@/app/mfe/appSetups';
import { stampAppliedThemeId } from '@/app/themes/themeIdAttribute';

// Register application-specific GTS schemas before constructing the FrontX app.
// These derived schemas encode application-level constraints (valid theme names,
// supported languages) and are not part of the core type system in
// @gears-frontx/gts-plugin. The screen extension type belongs to the screen
// domain, and its implementation (`mfe/screenDomain.ts`) registers it.
gtsPlugin.registerSchema(themeSchema);
gtsPlugin.registerSchema(languageCodeSchema);
gtsPlugin.registerSchema(languageSchema);
gtsPlugin.registerSchema(screenLabelsSchema);
gtsPlugin.registerSchema(telemetryReportContextSchema);

// Register accounts service (application-level service for user info)
apiRegistry.register(AccountsApiService);

// Initialize API services
apiRegistry.initialize({});

// Create FrontX app instance
// Register MfeHandlerMF to enable Module Federation MFE loading
// The auth plugin rides with the preset's config in the framework docs, but the
// exported `Presets` type declares `full` without arguments, so this template
// adds `auth()` the way it adds `microfrontends()`: on the builder. The plugin
// is the same one `full({ auth })` would append, dependencies included.
const app = createFrontX()
  .useAll(presets.full())
  .use(layout())
  // The development auth plugin (`app/auth/devAuth.ts`): that module passes
  // no auth config unless a development run sets `VITE_FRONTX_AUTH=1`, so a
  // production build and a default development start carry no `auth()` plugin.
  .use(devAuthPlugins())
  .use(microfrontends({
    typeSystem: gtsPlugin,
    mfeHandlers: [new MfeHandlerMF(FRONTX_MFE_ENTRY_MF, FRONTX_MFE_MANIFEST_MF, { provideManifest, errorsHandlingStrategy: new TransientRetryErrorsHandlingStrategy() })],
  }))
  .build();

// The sign-in triggers: a 401, or a start with no session, sends the chain that
// opens the sign-in modal. Wired only where the development auth config exists;
// a production build wires no trigger here and only removes a sign-in entry
// the page-load address named (`removeSignInEntryAtPageLoad`).
wireDevSignInTriggers(app);

// The root registry is built eagerly: the shell is the root runtime, so its
// registry is not tied to any mount window. From its construction on, the
// shell publishes its theme and language to its MFEs.
publishThemeAndLanguage(app, app.mfeRegistry!);

// Setups an added template installs (`mfe/appSetups.ts`). The shell names no
// template: the map is empty when no package ships an `app-setup.ts`.
offerAppSetups(import.meta.glob<AppSetupModule>('../verify_packages/*/src/app-setup.ts', { eager: true }));

// Register app-level effects (pass store dispatch, and the auth runtime when there is one)
registerBootstrapEffects(app.store.dispatch, app.auth);

// Register all themes (default theme has default:true, activates automatically)
app.themeRegistry.register(defaultTheme);
app.themeRegistry.register(lightTheme);
app.themeRegistry.register(darkTheme);
app.themeRegistry.register(draculaTheme);
app.themeRegistry.register(draculaLargeTheme);

// Apply the theme the user chose in an earlier session (the default, not
// stored, on a first visit), and remember every later choice
applyPersistedTheme(app.themeRegistry, DEFAULT_THEME_ID);
// Name the applied theme on <html> (data-theme-id), now and on every switch
stampAppliedThemeId(app.themeRegistry);

// Apply the language the user chose in an earlier session (the i18n plugin's
// startup English, not stored, on a first visit), and remember every later
// change, whatever sent it. Runs after the build so the i18n plugin's
// subscription is in place, and before the first render.
applyPersistedLanguage();

/**
 * Render application
 * Bootstrap happens automatically when Layout mounts
 *
 * Flow:
 * 1. App renders → Layout mounts → bootstrap dispatched
 * 2. Components show skeleton loaders (translationsReady = false)
 * 3. User fetched → language set → translations loaded
 * 4. Components re-render with actual text (translationsReady = true)
 * 5. MFE system loads and mounts extensions via MfeScreenContainer
 *
 * Note: Mock API is controlled via the FrontX Studio panel.
 * The mock plugin (included in full preset) handles mock plugin lifecycle automatically.
 */
// Studio is dev tooling whose provider restores mock mode, theme and language
// on mount. Without top-level await the render waits for loadStudioOverlay()
// so that restore runs in the same commit as the app; in a production build
// loadStudioOverlay() resolves to null and no Studio is rendered.
void loadStudioOverlay()
  .then((StudioOverlay) => {
    createRoot(document.getElementById('root')!, {
      // A component that throws in its first render reaches neither the
      // promise chain below (render only schedules the commit) nor the gate's
      // effect (a tree that throws never commits): react-dom reports it here,
      // as an uncaught error. The framework's own default answers with a
      // console error only, so the console report is kept and the page's boot
      // fallback is revealed on top - but only while the app has not yet
      // committed, because afterwards the fallback is dismissed for good and
      // the running app reports its own failures.
      onUncaughtError: (error: unknown) => {
        console.error('[app] uncaught error while rendering', error);
        if (appCommitted) return;
        const message = error instanceof Error ? error.message : String(error);
        revealBootFallback(message === '' ? 'render failed' : `render failed: ${message}`);
      },
    }).render(
      <StrictMode>
        <FrontXProvider app={app}>
          <BootFallbackGate>
            <App StudioOverlay={StudioOverlay} />
          </BootFallbackGate>
          <Toaster />
        </FrontXProvider>
      </StrictMode>
    );
    // The dismissal moved into BootFallbackGate's effect above: it must wait
    // for the first commit, which `render()` only schedules. The catch below
    // keeps its place for a failure of the render call itself.
  })
  .catch((error: unknown) => {
    console.error('[app] failed to render', error);
    // A render failure leaves a blank page, which is exactly what the
    // page's boot fallback (index.html) is for: reveal it with the error's
    // own message as the detail. The catch runs only when the render did
    // not happen, so the dismissal after a successful render above was not
    // reached either: the fallback still honours a reveal here, and this
    // call must stay behind that ordering.
    const message = error instanceof Error ? error.message : String(error);
    revealBootFallback(message === '' ? 'render failed' : `render failed: ${message}`);
  });

// Dev-only verification hooks. The shell defines only the convention: any
// installed verify package (src-app/verify_packages/*, delivered by
// templates) may ship src/dev-entry.ts — a side-effect module — and the
// shell loads every one it finds in dev. Which checks arrive, if any, is the
// installing template's business; the shell names no template and no
// package. import.meta.glob (not a bare import) because the packages are
// optional: the glob resolves to an empty map when the subtree is absent,
// and a bare specifier would never resolve anyway — native import() rejects
// bare specifiers even when the package is installed. Behind DEV so the
// entries and their dependencies are tree-shaken out of production builds.
// The two console lines keep "none installed" and "installed but broken"
// distinguishable for verification tooling that reads the console.
if (import.meta.env.DEV) {
  const devEntries = import.meta.glob('../verify_packages/*/src/dev-entry.ts');
  const entries = Object.entries(devEntries);
  if (entries.length === 0) {
    console.info('[verify-packages] none installed — no dev-time verification will run.');
  } else {
    for (const [entryPath, loadEntry] of entries) {
      loadEntry().catch((error: unknown) => {
        console.error(`[verify-packages] ${entryPath} is installed but failed to load:`, error);
      });
    }
  }
}
