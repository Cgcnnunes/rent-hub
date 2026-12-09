import { createAccountService } from './application/accounts/account-service.ts';
import { createAuthService } from './application/auth/auth-service.ts';
import type { Clock, EmailSender } from './application/auth/ports.ts';
import {
  createDocumentService,
  withDocumentBlocks,
} from './application/documents/document-service.ts';
import {
  createExpenseService,
  withExpenseBlocks,
} from './application/expenses/expense-service.ts';
import type { FileStorage } from './application/file-storage.ts';
import { getHealth } from './application/health.ts';
import { createLifecycleService } from './application/lifecycle/lifecycle-service.ts';
import type { PurgeSummary } from './application/lifecycle/lifecycle-service.ts';
import type { Logger } from './application/logger.ts';
import {
  createMaintenanceService,
  withMaintenanceBlocks,
} from './application/maintenance/maintenance-service.ts';
import type { MalwareScanner } from './application/malware-scanner.ts';
import type { PortfolioGuards } from './application/portfolio/ports.ts';
import {
  createContractGuards,
  createContractService,
} from './application/contracts/contract-service.ts';
import { createPortfolioService } from './application/portfolio/portfolio-service.ts';
import { createPreferencesService } from './application/preferences/preferences-service.ts';
import { createRentService } from './application/rent/rent-service.ts';
import { createAccountRoutes } from './account-routes.ts';
import { createAuthRoutes, createRequireUser } from './auth-routes.ts';
import { createContractRoutes } from './contract-routes.ts';
import { createDocumentRoutes } from './document-routes.ts';
import { createExpenseRoutes } from './expense-routes.ts';
import { createHandler } from './handler.ts';
import type { RequestHandler } from './handler.ts';
import { createPbkdf2PasswordHasher } from './infrastructure/crypto/pbkdf2-password-hasher.ts';
import { createWebSecrets } from './infrastructure/crypto/web-secrets.ts';
import { createSqlAccountRepository } from './infrastructure/sql/sql-account-repository.ts';
import { createSqlAuthRepository } from './infrastructure/sql/sql-auth-repository.ts';
import {
  CONTRACT_LIFECYCLES,
  createSqlContractRepository,
} from './infrastructure/sql/sql-contract-repository.ts';
import type { SqlDatabase } from './infrastructure/sql/sql-database.ts';
import {
  DOCUMENT_LIFECYCLES,
  createSqlDocumentRepository,
} from './infrastructure/sql/sql-document-repository.ts';
import {
  EXPENSE_LIFECYCLES,
  createSqlExpenseRepository,
} from './infrastructure/sql/sql-expense-repository.ts';
import { createSqlLifecycleRepository } from './infrastructure/sql/sql-lifecycle-repository.ts';
import type { SqlResourceLifecycle } from './infrastructure/sql/sql-lifecycle-repository.ts';
import {
  MAINTENANCE_LIFECYCLES,
  createSqlMaintenanceRepository,
} from './infrastructure/sql/sql-maintenance-repository.ts';
import {
  PORTFOLIO_LIFECYCLES,
  createSqlPortfolioRepository,
} from './infrastructure/sql/sql-portfolio-repository.ts';
import { createSqlPreferencesRepository } from './infrastructure/sql/sql-preferences-repository.ts';
import { createSqlRateLimiter } from './infrastructure/sql/sql-rate-limiter.ts';
import {
  RENT_LIFECYCLES,
  createSqlRentRepository,
} from './infrastructure/sql/sql-rent-repository.ts';
import { systemClock } from './infrastructure/system-clock.ts';
import { createLifecycleRoutes } from './lifecycle-routes.ts';
import { createMaintenanceRoutes } from './maintenance-routes.ts';
import { createPortfolioRoutes } from './portfolio-routes.ts';
import { createPreferencesRoutes } from './preferences-routes.ts';
import { createRentRoutes } from './rent-routes.ts';

export interface ApiOptions {
  appOrigin: string;
  clock?: Clock;
  database: SqlDatabase;
  emailSender: EmailSender;
  fileStorage: FileStorage;
  identifierKey: string;
  logger: Logger;
  // Without a scanner the API accepts no file.
  malwareScanner?: MalwareScanner;
  passwordIterations: number;
  portfolioGuards?: PortfolioGuards;
  resources?: SqlResourceLifecycle[];
}

export interface Application {
  handler: RequestHandler;

  purgeExpired(): Promise<PurgeSummary>;
}

export function createApplication(options: ApiOptions): Application {
  const clock = options.clock ?? systemClock;

  const secrets = createWebSecrets(options.identifierKey);

  const shared = {
    appOrigin: options.appOrigin,
    clock,
    emailSender: options.emailSender,
    rateLimiter: createSqlRateLimiter(options.database),
    secrets,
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

  const lifecycle = createLifecycleService({
    accounts,
    clock,
    fileStorage: options.fileStorage,
    logger: options.logger,
    repository: createSqlLifecycleRepository(options.database, [
      ...PORTFOLIO_LIFECYCLES,
      ...CONTRACT_LIFECYCLES,
      ...RENT_LIFECYCLES,
      ...DOCUMENT_LIFECYCLES,
      ...EXPENSE_LIFECYCLES,
      ...MAINTENANCE_LIFECYCLES,
      ...(options.resources ?? []),
    ]),
    secrets,
  });

  const portfolioRepository = createSqlPortfolioRepository(options.database);

  const contractRepository = createSqlContractRepository(options.database);

  const documentRepository = createSqlDocumentRepository(options.database);

  const expenseRepository = createSqlExpenseRepository(options.database);

  const maintenanceRepository = createSqlMaintenanceRepository(
    options.database,
  );

  const portfolio = createPortfolioService({
    accounts,
    clock,
    guards:
      options.portfolioGuards ??
      withMaintenanceBlocks(
        withExpenseBlocks(
          withDocumentBlocks(
            createContractGuards(contractRepository, clock),
            documentRepository,
          ),
          expenseRepository,
        ),
        maintenanceRepository,
      ),
    repository: portfolioRepository,
    secrets,
  });

  const rent = createRentService({
    accounts,
    clock,
    contracts: contractRepository,
    repository: createSqlRentRepository(options.database),
    secrets,
  });

  const contracts = createContractService({
    accounts,
    afterRenewal: rent.generateForRenewal,
    clock,
    documents: documentRepository,
    portfolio: portfolioRepository,
    repository: contractRepository,
    secrets,
  });

  const documents = createDocumentService({
    accounts,
    clock,
    fileStorage: options.fileStorage,
    repository: documentRepository,
    scanner: options.malwareScanner ?? null,
    secrets,
  });

  const expenses = createExpenseService({
    accounts,
    clock,
    documents: documentRepository,
    properties: portfolioRepository,
    repository: expenseRepository,
    secrets,
  });

  const maintenance = createMaintenanceService({
    accounts,
    clock,
    documents: documentRepository,
    expenses: expenseRepository,
    properties: portfolioRepository,
    repository: maintenanceRepository,
    secrets,
  });

  const preferences = createPreferencesService(
    createSqlPreferencesRepository(options.database),
    clock,
  );

  const requireUser = createRequireUser(auth);

  return {
    handler: createHandler(getHealth, options.logger, [
      createAuthRoutes(auth, options.appOrigin),
      createAccountRoutes(accounts, requireUser, options.appOrigin),
      createContractRoutes(contracts, requireUser, options.appOrigin),
      createDocumentRoutes(documents, requireUser, options.appOrigin),
      createExpenseRoutes(expenses, requireUser, options.appOrigin),
      createLifecycleRoutes(lifecycle, requireUser, options.appOrigin),
      createMaintenanceRoutes(maintenance, requireUser, options.appOrigin),
      createPortfolioRoutes(portfolio, requireUser, options.appOrigin),
      createPreferencesRoutes(preferences, requireUser, options.appOrigin),
      createRentRoutes(rent, requireUser, options.appOrigin),
    ]),

    purgeExpired: () => lifecycle.purgeExpired(),
  };
}

export function createApi(options: ApiOptions): RequestHandler {
  return createApplication(options).handler;
}
