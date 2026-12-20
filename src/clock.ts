// Corrects this device's clock against the web server's, so viewers on different devices
// see the same second of the broadcast. The server's Date header only has whole seconds, but
// requests spread across the moment its second ticks over pin the time down much closer.

export interface Sample {
  /** Local ms when the request went out. */
  sent: number;
  /** Local ms when the answer came back. */
  received: number;
  /** The server's Date header in ms: a whole second. */
  server: number;
}

export interface Offset {
  /** Server time minus local time, in ms. */
  offset: number;
  /** How far off the offset may be, in ms. */
  error: number;
}

/**
 * The true offset is in [server - received, server + 1000 - sent] for each sample; this
 * intersects them. Returns null without samples.
 */
export function estimateOffset(samples: Sample[]): Offset | null {
  let lo = -Infinity;
  let hi = Infinity;
  for (const { sent, received, server } of samples) {
    lo = Math.max(lo, server - received);
    hi = Math.min(hi, server + 1000 - sent);
  }
  const last = samples.at(-1);
  if (!last) return null;
  if (lo > hi) {
    // The answers disagree (a cached Date header, say): fall back to the middle of the last sample.
    return { offset: last.server + 500 - (last.sent + last.received) / 2, error: 1000 };
  }
  return { offset: (lo + hi) / 2, error: (hi - lo) / 2 };
}

/** Measures the offset with a dozen small requests to this site, or returns zero offset if it can't tell. */
export async function syncClock({ url = location.href, samples = 12, gapMs = 85 } = {}): Promise<Offset> {
  const taken: Sample[] = [];
  for (let i = 0; i < samples; i += 1) {
    try {
      const sent = Date.now();
      const response = await fetch(url, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(1000) });
      const received = Date.now();
      const server = Date.parse(response.headers.get('date') || '');
      if (Number.isFinite(server)) taken.push({ sent, received, server });
    } catch {
      // Offline or blocked: the device clock will do.
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, gapMs));
  }
  return estimateOffset(taken) || { offset: 0, error: Infinity };
}
