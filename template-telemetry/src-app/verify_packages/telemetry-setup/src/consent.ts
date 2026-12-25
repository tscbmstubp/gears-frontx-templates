/** The project's stored consent answer. The spike starts granted; a project starts from 'unknown'. */
import type { TelemetryConsentSnapshot } from '@gears-frontx/telemetry';

const KEY = 'app_telemetry_consent';

export const consent = {
  consentSource: (): TelemetryConsentSnapshot => {
    const stored = localStorage.getItem(KEY);
    return stored === null
      ? { state: 'granted', revocation: '', reset: '' }
      : (JSON.parse(stored) as TelemetryConsentSnapshot);
  },
  consentWriter: (snapshot: TelemetryConsentSnapshot): void => {
    localStorage.setItem(KEY, JSON.stringify(snapshot));
  },
};
