import { DEFAULT_PREFERENCES } from '@rent-hub/contracts';

export const ACCOUNT_STORAGE_KEY = 'rent-hub.account';

export const THEME_STORAGE_KEY = 'rent-hub.theme';

// Session storage, so a pending invitation lasts only for the tab that opened its link.
const INVITATION_STORAGE_KEY = 'rent-hub.invitation';

const INVITATION_TOKEN_PATTERN = /^[A-Za-z0-9_-]+$/;

export function rememberInvitation(token: string): void {
  if (INVITATION_TOKEN_PATTERN.test(token)) {
    window.sessionStorage.setItem(INVITATION_STORAGE_KEY, token);
  }
}

export function takeInvitation(): string | null {
  const token = window.sessionStorage.getItem(INVITATION_STORAGE_KEY);

  window.sessionStorage.removeItem(INVITATION_STORAGE_KEY);

  return token !== null && INVITATION_TOKEN_PATTERN.test(token) ? token : null;
}

// Removes what the browser keeps about a signed-in user and returns the page to the default theme.
export function forgetSession(): void {
  window.localStorage.removeItem(ACCOUNT_STORAGE_KEY);

  window.localStorage.removeItem(THEME_STORAGE_KEY);

  document.documentElement.dataset.theme = DEFAULT_PREFERENCES.theme;
}
