import {
  AreaEnum,
  CURRENCY,
  DASHBOARD_DATE_DAYS,
  DASHBOARD_RECENT_ACTIVITY,
} from '@rent-hub/contracts';
import type { Area, AreaAccess, Dashboard } from '@rent-hub/contracts';

import { addDays, allows, businessDate } from '../../domain/index.ts';
import type { AccountService } from '../accounts/index.ts';
import type { AuthenticatedUser, Clock } from '../auth/index.ts';
import type { ContractRepository } from '../contracts/index.ts';
import type { LifecycleService } from '../lifecycle/index.ts';
import type { MaintenanceRepository } from '../maintenance/index.ts';
import { calendarEvents, readsCalendar } from '../notifications/index.ts';
import type { PortfolioRepository } from '../portfolio/index.ts';
import type { RentRepository } from '../rent/index.ts';
import { byDueDate, overdueOf } from '../reports/index.ts';
import {
  importantDates,
  occupancy,
  openMaintenance,
} from './dashboard-sections.ts';
import { rentForecast } from './rent-forecast.ts';

const LAST_DAY_OFFSET = 1;

const NO_FILTER = { propertyId: null, status: null };

// The records the dashboard is worked out from; nothing about it is stored.
export interface DashboardDependencies {
  accounts: Pick<AccountService, 'getAccess'>;
  activity: Pick<LifecycleService, 'listActivity'>;
  clock: Clock;
  contracts: Pick<ContractRepository, 'list'>;
  maintenance: Pick<MaintenanceRepository, 'list'>;
  properties: Pick<PortfolioRepository, 'listProperties'>;
  rent: Pick<RentRepository, 'ledgers'>;
}

export interface DashboardService {
  // Every member may open it; each section needs read access to its areas.
  get(user: AuthenticatedUser, accountId: string): Promise<Dashboard>;
}

function readsAll(access: AreaAccess, areas: readonly Area[]): boolean {
  return areas.every((area) => allows(access[area], 'read'));
}

export function createDashboardService(
  dependencies: DashboardDependencies,
): DashboardService {
  const { accounts, activity, clock, contracts, maintenance, properties } =
    dependencies;

  const { rent } = dependencies;

  return {
    async get(user, accountId) {
      const { access } = await accounts.getAccess(user, accountId);

      const today = businessDate(clock.now());

      const reads = {
        activity: readsAll(access, [AreaEnum.ACTIVITY]),
        calendar: readsCalendar(access),
        maintenance: readsAll(access, [AreaEnum.MAINTENANCE]),
        payments: readsAll(access, [AreaEnum.PAYMENTS]),
        properties: readsAll(access, [AreaEnum.PROPERTIES]),
        rented: readsAll(access, [AreaEnum.PROPERTIES, AreaEnum.CONTRACTS]),
      };

      const [records, ledgers, work, active, archived, recent] =
        await Promise.all([
          contracts.list(accountId, null),
          rent.ledgers(accountId),
          maintenance.list(accountId, NO_FILTER),
          properties.listProperties(accountId, false),
          properties.listProperties(accountId, true),
          reads.activity
            ? activity.listActivity(
                user,
                accountId,
                DASHBOARD_RECENT_ACTIVITY,
                null,
              )
            : null,
        ]);

      const overdue = reads.payments
        ? records
            .flatMap((record) => {
              const ledger = ledgers.get(record.id);

              return ledger ? overdueOf(record, ledger, { access, today }) : [];
            })
            .sort(byDueDate)
        : null;

      const names = new Map(
        [...active, ...archived].map((property) => [
          property.id,
          property.name,
        ]),
      );

      const propertyNames = reads.properties ? names : null;

      const range = {
        from: today,
        to: addDays(today, DASHBOARD_DATE_DAYS - LAST_DAY_OFFSET),
      };

      return {
        activity: recent?.entries ?? null,
        currency: CURRENCY,
        dates: reads.calendar
          ? importantDates(
              calendarEvents({
                access,
                ledgers,
                maintenance: work,
                properties: [...active, ...archived],
                range,
                records,
                today,
              }),
            )
          : null,
        forecast: reads.payments
          ? rentForecast({ access, contracts: records, ledgers, today })
          : null,
        maintenance: reads.maintenance
          ? openMaintenance(work, propertyNames)
          : null,
        overdue,
        overdueTotal:
          overdue?.reduce((sum, entry) => sum + entry.remainingAmount, 0) ??
          null,
        properties: reads.rented ? occupancy(active, records, today) : null,
        today,
      };
    },
  };
}
