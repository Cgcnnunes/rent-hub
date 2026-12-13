import { createAccountService } from './application/accounts/index.ts';
import { createAuthService } from './application/auth/index.ts';
import type { Clock, EmailSender } from './application/auth/index.ts';
import { createDocumentService, withDocumentBlocks } from './application/documents/index.ts';
import { createExpenseService, withExpenseBlocks } from './application/expenses/index.ts';
import type { FileStorage, Logger, MalwareScanner } from './application/index.ts';
import { getHealth } from './application/index.ts';
import { createDashboardService } from './application/dashboard/index.ts';
import { createLifecycleService } from './application/lifecycle/index.ts';
import type { PurgeSummary } from './application/lifecycle/index.ts';
import {
  createMaintenanceService,
  withMaintenanceBlocks,
} from './application/maintenance/index.ts';
import { createNotificationService } from './application/notifications/index.ts';
import { createReportService } from './application/reports/index.ts';
import type { PortfolioGuards } from './application/portfolio/index.ts';
import { createContractGuards, createContractService } from './application/contracts/index.ts';
import { createPortfolioService } from './application/portfolio/index.ts';
import { createPreferencesService } from './application/preferences/index.ts';
import { createRentService } from './application/rent/index.ts';
import { createAccountRoutes } from './account-routes.ts';
import { createAuthRoutes, createRequireUser } from './auth-routes.ts';
import { createContractRoutes } from './contract-routes.ts';
import { createDashboardRoutes } from './dashboard-routes.ts';
import { createDocumentRoutes } from './document-routes.ts';
import { createExpenseRoutes } from './expense-routes.ts';
import { createHandler } from './handler.ts';
import type { RequestHandler } from './handler.ts';
import { createPbkdf2PasswordHasher, createWebSecrets } from './infrastructure/crypto/index.ts';
import {
  CONTRACT_LIFECYCLES,
  DOCUMENT_LIFECYCLES,
  EXPENSE_LIFECYCLES,
  MAINTENANCE_LIFECYCLES,
  PORTFOLIO_LIFECYCLES,
  RENT_LIFECYCLES,
  createSqlAccountRepository,
  createSqlAuthRepository,
  createSqlContractRepository,
  createSqlDocumentRepository,
  createSqlExpenseRepository,
  createSqlLifecycleRepository,
  createSqlMaintenanceRepository,
  createSqlNotificationRepository,
  createSqlPortfolioRepository,
  createSqlPreferencesRepository,
  createSqlRateLimiter,
  createSqlRentRepository,
} from './infrastructure/sql/index.ts';
import type { SqlDatabase, SqlResourceLifecycle } from './infrastructure/sql/index.ts';
import { systemClock } from './infrastructure/index.ts';
import { createLifecycleRoutes } from './lifecycle-routes.ts';
import { createMaintenanceRoutes } from './maintenance-routes.ts';
import { createNotificationRoutes } from './notification-routes.ts';
import { createReportRoutes } from './report-routes.ts';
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
  // The most bytes all accounts may store together; without it the application sets no limit.
  maximumStoredBytes?: number;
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

  const maintenanceRepository = createSqlMaintenanceRepository(options.database);

  const portfolio = createPortfolioService({
    accounts,
    clock,
    guards:
      options.portfolioGuards ??
      withMaintenanceBlocks(
        withExpenseBlocks(
          withDocumentBlocks(createContractGuards(contractRepository, clock), documentRepository),
          expenseRepository,
        ),
        maintenanceRepository,
      ),
    repository: portfolioRepository,
    secrets,
  });

  const rentRepository = createSqlRentRepository(options.database);

  const rent = createRentService({
    accounts,
    clock,
    contracts: contractRepository,
    repository: rentRepository,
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
    maximumStoredBytes: options.maximumStoredBytes ?? null,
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

  const notifications = createNotificationService({
    accounts,
    clock,
    contracts: contractRepository,
    maintenance: maintenanceRepository,
    preferences,
    properties: portfolioRepository,
    rent: rentRepository,
    repository: createSqlNotificationRepository(options.database),
  });

  const reports = createReportService({
    accounts,
    clock,
    contracts: contractRepository,
    expenses: expenseRepository,
    properties: portfolioRepository,
    rent: rentRepository,
  });

  const dashboard = createDashboardService({
    accounts,
    activity: lifecycle,
    clock,
    contracts: contractRepository,
    maintenance: maintenanceRepository,
    properties: portfolioRepository,
    rent: rentRepository,
  });

  const requireUser = createRequireUser(auth);

  return {
    handler: createHandler(getHealth, options.logger, [
      createAuthRoutes(auth, options.appOrigin),
      createAccountRoutes(accounts, requireUser, options.appOrigin),
      createContractRoutes(contracts, requireUser, options.appOrigin),
      createDashboardRoutes(dashboard, requireUser, options.appOrigin),
      createDocumentRoutes(documents, requireUser, options.appOrigin),
      createExpenseRoutes(expenses, requireUser, options.appOrigin),
      createLifecycleRoutes(lifecycle, requireUser, options.appOrigin),
      createMaintenanceRoutes(maintenance, requireUser, options.appOrigin),
      createNotificationRoutes(notifications, requireUser, options.appOrigin),
      createPortfolioRoutes(portfolio, requireUser, options.appOrigin),
      createPreferencesRoutes(preferences, requireUser, options.appOrigin),
      createRentRoutes(rent, requireUser, options.appOrigin),
      createReportRoutes(reports, requireUser, options.appOrigin),
    ]),

    purgeExpired: () => lifecycle.purgeExpired(),
  };
}

export function createApi(options: ApiOptions): RequestHandler {
  return createApplication(options).handler;
}
