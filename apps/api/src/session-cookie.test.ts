import { describe, expect, it } from 'vitest';

import { readSessionToken } from './session-cookie.ts';

function request(cookie?: string): Request {
  return new Request('http://localhost/', {
    headers: cookie ? { cookie } : {},
  });
}

describe('session cookie', () => {
  it('reads only the session cookie with a well-formed value', () => {
    const token = 'a'.repeat(43);

    expect(
      readSessionToken(
        request(`theme=dark; __Host-rent_hub_session=${token}; other=1`),
      ),
    ).toBe(token);
    expect(readSessionToken(request())).toBeNull();
    expect(readSessionToken(request(`rent_hub_session=${token}`))).toBeNull();
    expect(
      readSessionToken(request('__Host-rent_hub_session=has spaces!')),
    ).toBeNull();
  });
});
