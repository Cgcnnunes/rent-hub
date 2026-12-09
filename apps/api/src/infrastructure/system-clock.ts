import type { Clock } from '../application/auth/index.ts';

export const systemClock: Clock = {
  now() {
    return new Date();
  },
};
