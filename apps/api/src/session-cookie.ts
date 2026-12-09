import { HttpHeaderEnum } from '@rent-hub/contracts';

const COOKIE_NAME = '__Host-rent_hub_session';

const COOKIE_ATTRIBUTES = 'Path=/; HttpOnly; Secure; SameSite=Strict';

const COOKIE_SEPARATOR = ';';

const VALUE_SEPARATOR = '=';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

export function sessionCookie(token: string, maxAgeSeconds: number): string {
  return `${COOKIE_NAME}=${token}; ${COOKIE_ATTRIBUTES}; Max-Age=${maxAgeSeconds}`;
}

export function clearedSessionCookie(): string {
  return sessionCookie('', 0);
}

export function readSessionToken(request: Request): string | null {
  const header = request.headers.get(HttpHeaderEnum.COOKIE);

  if (!header) return null;

  for (const part of header.split(COOKIE_SEPARATOR)) {
    const separator = part.indexOf(VALUE_SEPARATOR);

    if (separator < 0 || part.slice(0, separator).trim() !== COOKIE_NAME) {
      continue;
    }

    const value = part.slice(separator + 1).trim();

    return TOKEN_PATTERN.test(value) ? value : null;
  }

  return null;
}
