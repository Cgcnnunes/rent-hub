import { createAccountService } from './application/accounts/account-service.ts';
import { createAuthService } from './application/auth/auth-service.ts';
import type { Clock, EmailSender } from './application/auth/ports.ts';
import { getHealth } from './application/health.ts';
import type { Logger } from './application/logger.ts';
import { createAccountRoutes } from './account-routes.ts';
import { createAuthRoutes, createRequireUser } from './auth-routes.ts';
import { createHandler } from './handler.ts';
import type { RequestHandler } from './handler.ts';
import { createPbkdf2PasswordHasher } from './infrastructure/crypto/pbkdf2-password-hasher.ts';
import { createWebSecrets } from './infrastructure/crypto/web-secrets.ts';
import { createSqlAccountRepository } from './infrastructure/sql/sql-account-repository.ts';
import { createSqlAuthRepository } from './infrastructure/sql/sql-auth-repository.ts';
import type { SqlDatabase } from './infrastructure/sql/sql-database.ts';
import { createSqlRateLimiter } from './infrastructure/sql/sql-rate-limiter.ts';
import { systemClock } from './infrastructure/system-clock.ts';

export interface ApiOptions {
  appOrigin: string;
  clock?: Clock;
  database: SqlDatabase;
  emailSender: EmailSender;
  identifierKey: string;
  logger: Logger;
  passwordIterations: number;
}

export function createApi(options: ApiOptions): RequestHandler {
  const shared = {
    appOrigin: options.appOrigin,
    clock: options.clock ?? systemClock,
    emailSender: options.emailSender,
    rateLimiter: createSqlRateLimiter(options.database),
    secrets: createWebSecrets(options.identifierKey),
  };

  const auth = createAuthService({
    ...shared,
    passwordHasher: createPbkdf2PasswordHasher(options.passwordIterations),
    repository: createSqlAuthRepository(options.database),
  });

  const accounts = createAccountService({
    ...shared,
    repository: createSqlAccountRepository(options.database),
  });

  return createHandler(getHealth, options.logger, [
    createAuthRoutes(auth, options.appOrigin),
    createAccountRoutes(accounts, createRequireUser(auth), options.appOrigin),
  ]);
}
