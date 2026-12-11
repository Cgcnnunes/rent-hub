import type { Logger } from '../application/index.ts';

export const consoleLogger: Logger = {
  info(event, fields = {}) {
    console.info({ ...fields, event });
  },
  error(event, fields = {}) {
    console.error({ ...fields, event });
  },
};
