const LAST_HANDLE_COOKIE = 'cfDailyLastHandle';

export function getLastHandle() {
  try {
    const m = document.cookie.match(new RegExp(`(?:^|; )${LAST_HANDLE_COOKIE}=([^;]*)`));
    return m ? decodeURIComponent(m[1]) : '';
  } catch {
    return '';
  }
}

export function rememberLastHandle(handle) {
  if (!handle) return;
  try {
    const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toUTCString();
    document.cookie = `${LAST_HANDLE_COOKIE}=${encodeURIComponent(handle)}; expires=${expires}; path=/; SameSite=Lax`;
  } catch {
    // cookie storage unavailable (private mode etc.) — auto-restore just won't fire
  }
}
