import { describe, expect, it } from 'vitest';

import { assertLocalEnvironment } from './local-environment.ts';

describe('local environment guard', () => {
  it('allows an unset or local environment', () => {
    expect(() => assertLocalEnvironment({})).not.toThrow();
    expect(() =>
      assertLocalEnvironment({ RENT_HUB_ENV: 'local' }),
    ).not.toThrow();
  });

  it('refuses every other environment name', () => {
    for (const name of ['prod', 'PROD', 'production', 'test', 'Local', '']) {
      expect(() => assertLocalEnvironment({ RENT_HUB_ENV: name })).toThrow(
        'Local commands and tests only run',
      );
    }
  });
});
