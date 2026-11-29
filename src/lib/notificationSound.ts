const SOUND_PREF_KEY = 'modana_admin_notif_sound_v1';

export function isNotificationSoundEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(SOUND_PREF_KEY);
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

/**
 * Plays a gentle, non-intrusive synthesized chime via Web Audio API.
 * Gracefully no-ops if muted or if browser blocks audio prior to user gesture.
 */
export function playAdminAlertSound(kind: 'new_order' | 'attention'): void {
  if (!isNotificationSoundEnabled()) return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes =
      kind === 'new_order'
        ? [
            { freq: 659.25, start: 0, duration: 0.14, gain: 0.08 }, // E5
            { freq: 880.0, start: 0.12, duration: 0.22, gain: 0.09 }, // A5
          ]
        : [
            { freq: 523.25, start: 0, duration: 0.13, gain: 0.08 }, // C5
            { freq: 440.0, start: 0.15, duration: 0.2, gain: 0.08 }, // A4
          ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      gainNode.gain.setValueAtTime(0.0001, now + n.start);
      gainNode.gain.exponentialRampToValueAtTime(n.gain, now + n.start + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.duration + 0.02);
    }

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore audio context restrictions
  }
}
