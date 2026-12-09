import {
  PASSWORD_MAXIMUM_LENGTH,
  PASSWORD_MINIMUM_LENGTH,
  SecondsPerEnum,
} from '@rent-hub/contracts';

const SESSION_DAYS = 7;

const SESSION_TOUCH_MINUTES = 5;

const PASSWORD_RESET_MINUTES = 30;

const SHORT_WINDOW_MINUTES = 15;

export const SESSION_IDLE_SECONDS = SecondsPerEnum.DAY;

export const SESSION_ABSOLUTE_SECONDS = SESSION_DAYS * SecondsPerEnum.DAY;

export const SESSION_TOUCH_INTERVAL_SECONDS =
  SESSION_TOUCH_MINUTES * SecondsPerEnum.MINUTE;

export const EMAIL_VERIFICATION_SECONDS = SecondsPerEnum.DAY;

export const PASSWORD_RESET_SECONDS =
  PASSWORD_RESET_MINUTES * SecondsPerEnum.MINUTE;

export { PASSWORD_MAXIMUM_LENGTH, PASSWORD_MINIMUM_LENGTH };

const LOGIN_FAILURE_MAXIMUM = 5;

const LOGIN_CLIENT_MAXIMUM = 20;

const REGISTER_CLIENT_MAXIMUM = 5;

const EMAIL_CLIENT_MAXIMUM = 10;

const EMAIL_ADDRESS_DAY_MAXIMUM = 5;

const CONFIRM_CLIENT_MAXIMUM = 10;

export interface RateLimit {
  limit: number;
  scope: string;
  windowSeconds: number;
}

const SHORT_WINDOW_SECONDS = SHORT_WINDOW_MINUTES * SecondsPerEnum.MINUTE;

export const LOGIN_FAILURE_LIMIT: RateLimit = {
  limit: LOGIN_FAILURE_MAXIMUM,
  scope: 'login-failure',
  windowSeconds: SHORT_WINDOW_SECONDS,
};

export const LOGIN_CLIENT_LIMIT: RateLimit = {
  limit: LOGIN_CLIENT_MAXIMUM,
  scope: 'login-client',
  windowSeconds: SHORT_WINDOW_SECONDS,
};

export const REGISTER_CLIENT_LIMIT: RateLimit = {
  limit: REGISTER_CLIENT_MAXIMUM,
  scope: 'register-client',
  windowSeconds: SecondsPerEnum.HOUR,
};

export const EMAIL_CLIENT_LIMIT: RateLimit = {
  limit: EMAIL_CLIENT_MAXIMUM,
  scope: 'email-client',
  windowSeconds: SecondsPerEnum.HOUR,
};

export const EMAIL_ADDRESS_MINUTE_LIMIT: RateLimit = {
  limit: 1,
  scope: 'email-address-minute',
  windowSeconds: SecondsPerEnum.MINUTE,
};

export const EMAIL_ADDRESS_DAY_LIMIT: RateLimit = {
  limit: EMAIL_ADDRESS_DAY_MAXIMUM,
  scope: 'email-address-day',
  windowSeconds: SecondsPerEnum.DAY,
};

export const CONFIRM_CLIENT_LIMIT: RateLimit = {
  limit: CONFIRM_CLIENT_MAXIMUM,
  scope: 'confirm-client',
  windowSeconds: SHORT_WINDOW_SECONDS,
};
