import type { ContractParty } from '@rent-hub/contracts';

import type { AccountService } from '../accounts/index.ts';
import type { Clock } from '../auth/index.ts';
import type { ContractRepository } from '../contracts/index.ts';
import type { MaintenanceRepository } from '../maintenance/index.ts';
import type { PortfolioRepository } from '../portfolio/index.ts';
import type { PreferencesService } from '../preferences/index.ts';
import type { RentRepository } from '../rent/index.ts';

// Only the alerts a member has read are stored; every other alert is unread.
export interface NotificationRepository {
  // The moment each read alert was read, by the alert's identifier.
  listReads(accountId: string, userId: string): Promise<Map<string, string>>;

  // Marking an alert read again keeps the first moment.
  markRead(
    accountId: string,
    userId: string,
    notificationId: string,
    readAt: string,
  ): Promise<void>;

  markUnread(
    accountId: string,
    userId: string,
    notificationId: string,
  ): Promise<void>;
}

// The records that alerts and calendar events are read from.
export interface NotificationSources {
  accounts: AccountService;
  clock: Clock;
  contracts: Pick<ContractRepository, 'list'>;
  maintenance: Pick<MaintenanceRepository, 'list'>;
  preferences: Pick<PreferencesService, 'get'>;
  properties: Pick<PortfolioRepository, 'listProperties'>;
  rent: Pick<RentRepository, 'ledgers'>;
}

export interface NotificationDependencies extends NotificationSources {
  repository: NotificationRepository;
}

// Where a record is: its property and room, named only for members who can read properties.
export interface RecordPlace {
  property: ContractParty;
  room: ContractParty | null;
}

export type NotificationErrorReason = 'forbidden' | 'not_found';

export class NotificationError extends Error {
  readonly reason: NotificationErrorReason;

  constructor(reason: NotificationErrorReason) {
    super(reason);
    this.reason = reason;
  }
}
