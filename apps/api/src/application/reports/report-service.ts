import { AreaEnum } from '@rent-hub/contracts';
import type {
  Area,
  AreaAccess,
  ExpenseCategory,
  ExpenseReport,
  PaymentReport,
  PortfolioReport,
} from '@rent-hub/contracts';

import { allows, businessDate, yearPeriod } from '../../domain/index.ts';
import type { AccountService } from '../accounts/index.ts';
import type { AuthenticatedUser, Clock } from '../auth/index.ts';
import type { ContractRecord, ContractRepository } from '../contracts/index.ts';
import type { ExpenseRepository } from '../expenses/index.ts';
import type { PortfolioRepository } from '../portfolio/index.ts';
import type { RentRepository } from '../rent/index.ts';
import { expenseReport } from './expense-report.ts';
import { paymentReport } from './payment-report.ts';
import { portfolioReport } from './portfolio-report.ts';

// The records reports are worked out from; nothing about a report is stored.
export interface ReportDependencies {
  accounts: Pick<AccountService, 'getAccess'>;
  clock: Clock;
  contracts: Pick<ContractRepository, 'list'>;
  expenses: Pick<ExpenseRepository, 'list'>;
  properties: Pick<PortfolioRepository, 'listProperties'>;
  rent: Pick<RentRepository, 'ledgers'>;
}

// What a report covers: one calendar year, and one property when it names one.
export interface ReportScope {
  propertyId: string | null;
  year: number;
}

export interface ExpenseReportScope extends ReportScope {
  category: ExpenseCategory | null;
}

export class ReportForbiddenError extends Error {
  constructor() {
    super('forbidden');
  }
}

export interface ReportService {
  expenses(
    user: AuthenticatedUser,
    accountId: string,
    scope: ExpenseReportScope,
  ): Promise<ExpenseReport>;

  payments(
    user: AuthenticatedUser,
    accountId: string,
    scope: ReportScope,
  ): Promise<PaymentReport>;

  portfolio(
    user: AuthenticatedUser,
    accountId: string,
    scope: ReportScope,
  ): Promise<PortfolioReport>;
}

function inScope(record: { propertyId: string }, scope: ReportScope): boolean {
  return scope.propertyId === null || record.propertyId === scope.propertyId;
}

export function createReportService(
  dependencies: ReportDependencies,
): ReportService {
  const { accounts, clock, contracts, expenses, properties, rent } =
    dependencies;

  // The member's access, once each area the report reads allows reading.
  async function access(
    user: AuthenticatedUser,
    accountId: string,
    areas: readonly Area[],
  ): Promise<AreaAccess> {
    const granted = (await accounts.getAccess(user, accountId)).access;

    if (!areas.every((area) => allows(granted[area], 'read'))) {
      throw new ReportForbiddenError();
    }

    return granted;
  }

  async function contractsIn(
    accountId: string,
    scope: ReportScope,
  ): Promise<ContractRecord[]> {
    return (await contracts.list(accountId, null)).filter((record) =>
      inScope(record, scope),
    );
  }

  return {
    async expenses(user, accountId, scope) {
      await access(user, accountId, [AreaEnum.EXPENSES]);

      const year = yearPeriod(scope.year);

      const records = await expenses.list(accountId, {
        category: scope.category,
        from: year.startDate,
        propertyId: scope.propertyId,
        to: year.endDate,
      });

      return expenseReport(scope.year, records);
    },

    async payments(user, accountId, scope) {
      const granted = await access(user, accountId, [AreaEnum.PAYMENTS]);

      const [records, ledgers] = await Promise.all([
        contractsIn(accountId, scope),
        rent.ledgers(accountId),
      ]);

      return paymentReport({
        access: granted,
        contracts: records,
        ledgers,
        today: businessDate(clock.now()),
        year: scope.year,
      });
    },

    async portfolio(user, accountId, scope) {
      await access(user, accountId, [AreaEnum.PROPERTIES, AreaEnum.CONTRACTS]);

      const [records, active, archived] = await Promise.all([
        contractsIn(accountId, scope),
        properties.listProperties(accountId, false),
        properties.listProperties(accountId, true),
      ]);

      return portfolioReport({
        contracts: records,
        properties: [...active, ...archived].filter(
          (property) =>
            scope.propertyId === null || property.id === scope.propertyId,
        ),
        today: businessDate(clock.now()),
        year: scope.year,
      });
    },
  };
}
