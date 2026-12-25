import React from 'react';
import type { ChildMfeBridge, MfeMountContext } from '@gears-frontx/react/mfe';
import { ThemeAwareReactLifecycle } from '@gears-frontx/react/mfe';
import { PortalContainerProvider } from '@gears-frontx/ui-kit';
import { FRONTX_SHARED_PROPERTY_THEME } from './shellContract';
import kitThemeCss from '@gears-frontx/ui-kit/theme.css?inline';
import { mfeApp } from './init';
import { anchorKitThemeOnShadowHost } from './shared/anchorKitThemeOnShadowHost';
import { kitThemeScopeFor } from './shared/kitThemeScope';
import { DEFAULT_THEME_ID, readBridgeProperty } from './shared/readBridgeProperty';
import { createBlankReporter, type BlankReporter } from './shared/telemetryReporter';
import { HomeScreen } from './screens/home/HomeScreen';

/**
 * `@gears-frontx/ui-kit`'s design tokens, scoped to this MFE's shadow root.
 *
 * Rewritten once at module load rather than per mount: the source never
 * changes, and every mounted instance appends the same text.
 *
 * The alternative — loading `theme.css` into the host document instead — is
 * rejected on purpose: the host document's token declarations belong to the
 * shell (which imports the kit's CSS at its own entry), and this MFE cannot
 * assume which shell build hosts it. Anchoring the kit's tokens on this
 * shadow host keeps the screens correct in any host.
 */
const kitThemeCssForShadowRoot = anchorKitThemeOnShadowHost(kitThemeCss);

class ScreenLifecycle extends ThemeAwareReactLifecycle {
  /*
   * The container the current mount handed over, cleared again at unmount.
   * The base class renders the screen during super.mount(), so renderContent
   * reads it from this field rather than receiving it any other way.
   */
  private portalContainer: HTMLElement | ShadowRoot | undefined;

  /*
   * The base class keeps one React root per instance, so one subscription is
   * kept: every mount cancels the previous one, so a remount (same or another
   * container) never leaks a listener.
   */
  private unsubscribeFromTheme: (() => void) | null = null;

  /** Lives from mount to unmount; the screen records through it. */
  private reporter: BlankReporter | undefined;

  constructor() {
    // ThemeAwareReactLifecycle consumes the host handoff and passes the
    // shared server-state runtime into FrontXProvider for this mounted root.
    super(mfeApp);
  }

  /**
   * The host itself carries the shell's kit scope, so it follows the shell
   * theme and not the OS colour scheme: the kit's dark block is rewritten onto
   * `:host` (anchorKitThemeOnShadowHost), and a featureless host matches its
   * `prefers-color-scheme` fallback, which is how an OS set to dark painted
   * the host dark inside a light shell. Reading the current theme and
   * subscribing here mirrors HomeScreen, and unmount cancels the subscription.
   */
  override mount(
    container: Element | ShadowRoot,
    bridge: ChildMfeBridge,
    mountContext?: MfeMountContext
  ): void {
    // Every mount cancels the previous subscription first, so a stale listener
    // cannot keep stamping a host the new subscription owns.
    this.unsubscribeFromTheme?.();
    this.unsubscribeFromTheme = null;

    // Recorded before super.mount() on purpose: the base class renders the
    // screen during that call, so the first commit has to find the container
    // already here.
    this.portalContainer =
      container instanceof HTMLElement || container instanceof ShadowRoot ? container : undefined;

    this.closeReporter();
    this.reporter = createBlankReporter(bridge);

    super.mount(container, bridge, mountContext);

    const host = container instanceof ShadowRoot ? container.host : container;
    host.setAttribute(
      'data-theme',
      kitThemeScopeFor(readBridgeProperty(bridge, FRONTX_SHARED_PROPERTY_THEME, DEFAULT_THEME_ID))
    );
    this.unsubscribeFromTheme = bridge.subscribeToProperty(
      FRONTX_SHARED_PROPERTY_THEME,
      (property) => {
        if (typeof property.value === 'string') {
          host.setAttribute('data-theme', kitThemeScopeFor(property.value));
        }
      }
    );
  }

  /**
   * Cancels the theme subscription before the base teardown. The attribute is
   * left in place on purpose: the host belongs to the shell's domain slot,
   * where the last scope is harmless.
   */
  override async unmount(container: Element | ShadowRoot): Promise<void> {
    this.unsubscribeFromTheme?.();
    this.unsubscribeFromTheme = null;
    this.portalContainer = undefined;
    // The base class unmounts the React root synchronously inside this call, so
    // records the screen makes in its cleanup are in the reporter when it
    // flushes. The bridge still sends: the runtime deactivates it only after
    // this method returned.
    const unmounted = super.unmount(container);
    this.closeReporter();
    return unmounted;
  }

  private closeReporter(): void {
    this.reporter?.flush();
    this.reporter?.dispose();
    this.reporter = undefined;
  }

  /**
   * The base class adopts the host document's stylesheets into the shadow root;
   * the kit's tokens are not among them, and this is the hook the base class
   * documents for exactly that gap.
   *
   * These tokens compose with the base resets the same base class injects:
   * `injectBaseResets` paints `:host` with `var(--foreground)` and
   * `var(--background)` (full CSS colours since the shell's token migration),
   * and the kit declares those same names as complete colours on the same
   * `:host`, so the host paints in the kit's palette for the active theme.
   * The kit's own `[data-theme]` rule paints the screen root, which is the
   * shadow root's only rendered child and sits at the host's origin covering
   * its full width and height. A screen that leaves part of the host
   * uncovered has to paint the host itself. The lifecycle also puts the
   * shell's kit scope on the host in `mount` (kept current through the theme
   * subscription), so the host follows the shell theme and not the OS colour
   * scheme.
   *
   * `@gears-frontx/mfes` exports `injectStylesheet`, which is these three lines
   * plus id-keyed idempotency, and is deliberately not used: it takes a
   * `ShadowRoot` where this hook is handed `Element | ShadowRoot`, and the
   * package is not a runtime dependency of an MFE.
   */
  protected override initializeStyles(container: Element | ShadowRoot): void {
    const style = document.createElement('style');
    style.textContent = kitThemeCssForShadowRoot;
    container.appendChild(style);
  }

  /**
   * Wraps the screen in the kit's `PortalContainerProvider` with the mount
   * container as its value: a `ShadowRoot` when the lifecycle is mounted into
   * one, the element otherwise. Kit overlays resolve their popup target
   * through that provider, so the screen gets kit popups inside its own
   * shadow root with no action by the author, and an overlay's own
   * `container` prop keeps winning over the provider. With no container of
   * either kind recorded, the screen renders without the provider and the
   * kit's own default applies.
   */
  protected override renderContent(bridge: ChildMfeBridge): React.ReactNode {
    const screen = <HomeScreen bridge={bridge} reporter={this.reporter} />;
    if (this.portalContainer === undefined) {
      return screen;
    }
    return (
      <PortalContainerProvider value={this.portalContainer}>{screen}</PortalContainerProvider>
    );
  }
}

/**
 * Export a singleton instance of the lifecycle class.
 * Module Federation expects a default export; the handler calls
 * moduleFactory() which returns this module, then validates it
 * has mount/unmount methods.
 */
export default new ScreenLifecycle();
