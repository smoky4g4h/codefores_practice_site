export function isQuietHours(prefs, now = new Date()) {
  if (!prefs?.quietStart || !prefs?.quietEnd) return false;
  const toMin = (hhmm) => {
    const [h, m] = String(hhmm).split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const cur = now.getHours() * 60 + now.getMinutes();
  const start = toMin(prefs.quietStart);
  const end = toMin(prefs.quietEnd);
  if (start <= end) {
    return cur >= start && cur < end;
  }
  return cur >= start || cur < end;
}

export async function requestNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.requestPermission();
}

export function sendBrowserNotification({ title, body, dedupeKey, prefs }) {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (!prefs?.enabled) return false;
  if (Notification.permission !== 'granted') return false;
  if (isQuietHours(prefs)) return false;

  if (dedupeKey) {
    try {
      if (localStorage.getItem(`cf-notif:${dedupeKey}`)) return false;
      localStorage.setItem(`cf-notif:${dedupeKey}`, '1');
    } catch {
      // Ignore storage errors
    }
  }

  new Notification(title, {
    body,
    icon: '/icon.svg',
    tag: dedupeKey || undefined,
  });
  return true;
}

export function getStarredContestIds() {
  try {
    return JSON.parse(localStorage.getItem('cf-daily-contest-reminders') || '[]');
  } catch {
    return [];
  }
}

export function toggleStarredContestId(contestId) {
  const list = getStarredContestIds();
  const next = list.includes(contestId)
    ? list.filter((id) => id !== contestId)
    : [...list, contestId];
  try {
    localStorage.setItem('cf-daily-contest-reminders', JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}
