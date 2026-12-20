export interface NotificationPrefs {
  soundEnabled: boolean;
  vibrateEnabled: boolean;
  popupEnabled: boolean;
}

const PREFS_KEY = 'pamdes_notif_prefs_v1';

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  soundEnabled: true,
  vibrateEnabled: true,
  popupEnabled: true,
};

export function loadNotificationPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_NOTIFICATION_PREFS;
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      soundEnabled: parsed.soundEnabled !== false,
      vibrateEnabled: parsed.vibrateEnabled !== false,
      popupEnabled: parsed.popupEnabled !== false,
    };
  } catch {
    return DEFAULT_NOTIFICATION_PREFS;
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/**
 * Plays a crisp, pleasant dual-tone bell chime synthesized via Web Audio API.
 * Works offline without external audio files.
 */
export function playNotificationChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [
      { freq: 659.25, start: 0, dur: 0.16 }, // E5
      { freq: 880.0, start: 0.14, dur: 0.28 }, // A5
    ];

    notes.forEach((n) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      gain.gain.setValueAtTime(0.0001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(0.22, now + n.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.02);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 900);
  } catch {
    // Autoplay policy may block sound before user interaction
  }
}

export function vibrateDevice(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([180, 90, 180]);
    }
  } catch {
    // ignore unsupported device vibration
  }
}

export async function showDeviceNotification(
  title: string,
  body: string,
  tag = 'pamdes-ops'
): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    const options: NotificationOptions = {
      body,
      tag,
      icon: '/pwa-192x192.png',
      badge: '/favicon-32x32.png',
      requireInteraction: false,
    };

    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return;
      }
    }

    new Notification(title, options);
  } catch {
    // Ignore notification display failures
  }
}

export function triggerAppNotification(
  title: string,
  body: string,
  prefs: NotificationPrefs,
  tag = 'pamdes-ops'
): void {
  if (prefs.soundEnabled) {
    playNotificationChime();
  }
  if (prefs.vibrateEnabled) {
    vibrateDevice();
  }
  void showDeviceNotification(title, body, tag);
}
