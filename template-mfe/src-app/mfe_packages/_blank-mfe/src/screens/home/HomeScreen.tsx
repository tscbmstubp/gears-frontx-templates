import React, { useEffect, useRef } from 'react';
import type { ChildMfeBridge } from '@gears-frontx/react/mfe';
import { useSharedProperty } from '@gears-frontx/react/mfe';
import { Skeleton } from '@gears-frontx/ui-kit';
import { useScreenTranslations } from '../../shared/useScreenTranslations';
import { useHostDirection } from '../../shared/useHostDirection';
import { kitThemeScopeFor } from '../../shared/kitThemeScope';
import { DEFAULT_THEME_ID } from '../../shared/readBridgeProperty';
import type { BlankReporter } from '../../shared/telemetryReporter';
import styles from './HomeScreen.module.css';
import { FRONTX_SHARED_PROPERTY_THEME, FRONTX_SHARED_PROPERTY_LANGUAGE } from '../../shellContract';

// Stable reference for translation modules (hoisted to module level to prevent re-render loops)
const languageModules = import.meta.glob('./i18n/*.json') as Record<
  string,
  () => Promise<{ default: Record<string, string> }>
>;

/**
 * Props for the HomeScreen component.
 */
interface HomeScreenProps {
  bridge: ChildMfeBridge;
  /** The package's telemetry reporter; the lifecycle creates it at mount. */
  reporter?: BlankReporter;
}

/**
 * The screen this package contributes.
 *
 * It is a minimal working screen - one heading and one empty-state paragraph -
 * kept working by the plumbing it demonstrates:
 * - Shadow DOM isolation
 * - Bridge communication with the host
 * - Theme property subscription
 * - Language property subscription
 * - MFE-local i18n with dynamic translation loading
 * - A component from @gears-frontx/ui-kit, styled from its design tokens
 *
 * Replace the heading and the paragraph with the real screen; keep the wiring.
 */
export const HomeScreen: React.FC<HomeScreenProps> = ({ bridge, reporter }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const sharedTheme = useSharedProperty(FRONTX_SHARED_PROPERTY_THEME, { bridge, fallback: DEFAULT_THEME_ID });
  const theme = typeof sharedTheme === 'string' ? sharedTheme : DEFAULT_THEME_ID;
  const sharedLanguage = useSharedProperty(FRONTX_SHARED_PROPERTY_LANGUAGE, { bridge, fallback: 'en' });
  const language = typeof sharedLanguage === 'string' ? sharedLanguage : 'en';
  useHostDirection(containerRef, language);

  const languageAtMount = useRef(language);
  useEffect(() => {
    reporter?.record('blank.home_viewed', { language: languageAtMount.current });
    return () => {
      reporter?.record('blank.home_left', { reason: 'unmount' });
    };
  }, [reporter]);

  const { t, loading } = useScreenTranslations(languageModules, bridge);

  const kitThemeScope = kitThemeScopeFor(theme);

  /*
   * The `data-testid` attributes below are verification API, not decoration.
   * A screen renders inside a shadow root, so selectors issued from outside it
   * cannot reach these nodes; browser verification runs an eval inside the root
   * and addresses controls by testid. Accessibility-snapshot refs are ephemeral
   * and have to be re-learned after every navigation, which these ids replace.
   * `screen-root` is present in every branch, so a run has one node to wait for
   * before deciding which state the screen settled into. Every screen copied
   * from this scaffold inherits the contract: keep a `screen-<control>` testid
   * on each interactive control and on each state region, and rename the id
   * with the control rather than dropping it.
   */

  // Show skeleton while translations are loading
  if (loading) {
    return (
      // A Skeleton carries no loading semantics of its own; the region announces them.
      <div
        ref={containerRef}
        className={styles.screen}
        data-theme={kitThemeScope}
        data-testid="screen-root"
        role="status"
        aria-busy="true"
      >
        <div className={styles.placeholders} data-testid="screen-loading">
          <Skeleton className={styles.placeholderTitle} />
          <Skeleton className={styles.placeholderLine} />
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={styles.screen}
      data-theme={kitThemeScope}
      data-testid="screen-root"
    >
      <div className={styles.intro}>
        <h1 className={styles.title} data-testid="screen-title">
          {t('title')}
        </h1>
        <p className={styles.description} data-testid="screen-empty-state">
          {t('empty_state')}
        </p>
        {/* Prototype control with an untranslated label: it exists to record a primary action. */}
        <button
          type="button"
          data-testid="screen-refresh"
          onClick={() => reporter?.recordAction('home.refresh', 'primary')}
        >
          Refresh
        </button>
      </div>
    </div>
  );
};

HomeScreen.displayName = 'HomeScreen';
