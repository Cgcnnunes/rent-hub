import type { Clock } from '../application/auth/ports.ts';

export const systemClock: Clock = {
  now() {
    return new Date();
  },
};
