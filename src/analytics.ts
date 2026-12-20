// Visit counting with Google Analytics, on the published site only.
//
// Nothing loads on localhost, or for visitors whose browser asks sites not to track them
// (Global Privacy Control or Do Not Track). Google signals and ad personalization are off,
// so visits are counted but not used for advertising.

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag: (...args: unknown[]) => void;
  }
  interface Navigator {
    globalPrivacyControl?: boolean;
  }
}

type Params = Record<string, string | number | boolean | undefined>;

const MEASUREMENT_ID = 'G-3NNLC1G583';
const LIVE_HOSTS = ['hosseinkarami.github.io'];

const optedOut = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
const enabled = LIVE_HOSTS.includes(location.hostname) && !optedOut;

if (enabled) {
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    // gtag reads the arguments object itself, so this can't be a rest parameter.
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', MEASUREMENT_ID, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
  document.head.append(script);
}

/** Records one event, such as a search or a click through to a store. Does nothing when counting is off. */
export function track(name: string, params: Params = {}): void {
  if (enabled) window.gtag('event', name, params);
}

let pending: ReturnType<typeof setTimeout> | undefined;

/**
 * Records the channel someone settles on. Flipping through channels quickly
 * counts only the one they stop at, after 1.5 seconds.
 */
export function trackChannel(params: Params): void {
  clearTimeout(pending);
  pending = setTimeout(() => track('channel_view', params), 1500);
}
