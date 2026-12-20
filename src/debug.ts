// An on-screen log of the sound, opened with ?debug: the speech engine's events, whether each
// tap counted as one, and the audio state. Phones have no console to read without a cable.
type Extra = Navigator & { audioSession?: { type: string }; userActivation?: { isActive: boolean } };

export function showAudio(): void {
  const box = document.createElement('pre');
  box.style.cssText =
    'position:fixed;inset:auto 8px 8px;z-index:99;max-height:45vh;overflow:auto;margin:0;padding:8px 10px;' +
    'font:11px/1.45 ui-monospace,Menlo,monospace;background:#000d;color:#9f9;border-radius:8px;white-space:pre-wrap;pointer-events:none';
  document.body.append(box);
  const lines: string[] = [];
  const log = (text: string) => {
    lines.push((performance.now() / 1000).toFixed(1).padStart(6) + 's  ' + text);
    box.textContent = lines.slice(-16).join('\n');
  };
  const nav = navigator as Extra;
  log(navigator.userAgent.replace(/^Mozilla\/5\.0 /, ''));
  if (typeof speechSynthesis === 'undefined') return log('this browser has no speech synthesis');

  const english = () => speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
  log('voices: ' + speechSynthesis.getVoices().length + ', English: ' + english().length);
  speechSynthesis.addEventListener?.('voiceschanged', () => log('voices loaded: ' + english().length + ' English'));

  const speak = speechSynthesis.speak.bind(speechSynthesis);
  speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
    const at = performance.now();
    const text = u.text.trim() ? '"' + u.text.slice(0, 28) + '…"' : '(silent unlock)';
    log('speak ' + text + ' voice=' + (u.voice?.name ?? 'default') + ' tap=' + (nav.userActivation?.isActive ?? '?'));
    u.addEventListener('start', () => log('  started after ' + Math.round(performance.now() - at) + ' ms'));
    u.addEventListener('end', () => log('  ended after ' + Math.round(performance.now() - at) + ' ms'));
    u.addEventListener('error', (e) => log('  error: ' + e.error));
    speak(u);
  };
  for (const type of ['touchend', 'click']) {
    document.addEventListener(
      type,
      () => log(type + ' tap=' + (nav.userActivation?.isActive ?? '?') + ' session=' + (nav.audioSession?.type ?? 'none')),
      { capture: true, passive: true },
    );
  }
}
