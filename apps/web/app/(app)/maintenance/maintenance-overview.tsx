'use client';

import { AccessLevelEnum, MAINTENANCE_STATUSES } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import { listMaintenance, statusOf } from '../../_lib/maintenance-api';
import type { MaintenanceFilters } from '../../_lib/maintenance-api';
import { useDay } from '../contracts/contracts-shared';
import { loadProperties } from '../expenses/expenses-shared';
import { SelectField } from '../payments/rent-shared';
import { useLoad } from '../properties/portfolio-shared';
import { PagePathEnum } from '../../_lib/paths';

import {
  MaintenanceLoadFailure,
  MaintenanceRows,
  STATUS_LABELS,
  isPending,
} from './maintenance-shared';

// The value of a choice that leaves everything in.
const EVERYTHING = '';

const KEY_SEPARATOR = ':';

const SINGLE = 1;

// Says how many pieces of work still need attention: "Há 2 trabalhos por tratar."
export function pendingSentence(count: number): string {
  const noun =
    count === SINGLE
      ? MESSAGES.maintenanceCountOne
      : MESSAGES.maintenanceCountMany;

  return `${MESSAGES.maintenanceCountStart} ${count} ${noun}.`;
}

export function MaintenanceOverview(): ReactNode {
  const { account } = useSession();

  const day = useDay();

  const [propertyChoice, setPropertyChoice] = useState(EVERYTHING);

  const [statusChoice, setStatusChoice] = useState(EVERYTHING);

  const { state: propertyState } = useLoad(account.id, () =>
    loadProperties(account.id, account.access),
  );

  const properties = propertyState.status === 'ready' ? propertyState.data : [];

  // A property chosen in another account is not a choice in this one.
  const propertyId =
    properties.find((property) => property.id === propertyChoice)?.id ?? null;

  const filters: MaintenanceFilters = {
    propertyId,
    status: statusOf(statusChoice),
  };

  const { retry, state } = useLoad(
    [account.id, propertyId, filters.status].join(KEY_SEPARATOR),
    () => listMaintenance(account.id, filters),
  );

  const canRecord =
    account.access.maintenance === AccessLevelEnum.EDITOR &&
    account.access.properties !== AccessLevelEnum.NO_ACCESS;

  const records = state.status === 'ready' ? state.data : null;

  const pending = records?.filter(isPending) ?? [];

  const closed = records?.filter((record) => !isPending(record)) ?? [];

  const isUnfiltered = propertyId === null && filters.status === null;

  return (
    <>
      <PageHeader
        description={MESSAGES.maintenanceListDescription}
        title={MESSAGES.areaMaintenance}
      />
      {canRecord ? (
        <section className="next">
          <h2 className="panel__title">{MESSAGES.maintenanceNextTitle}</h2>
          <p>{MESSAGES.maintenanceNextText}</p>
          <div className="form__actions">
            <Link
              className="button button--primary"
              href={PagePathEnum.NEW_MAINTENANCE}
            >
              {MESSAGES.maintenanceAdd}
            </Link>
          </div>
        </section>
      ) : null}
      <Panel title={MESSAGES.expenseFilterTitle}>
        <div className="form">
          {properties.length > 0 ? (
            <SelectField
              label={MESSAGES.expensePropertyLabel}
              onChange={setPropertyChoice}
              value={propertyId ?? EVERYTHING}
            >
              <option value={EVERYTHING}>
                {MESSAGES.expenseAllProperties}
              </option>
              {properties.map((property) => (
                <option key={property.id} value={property.id}>
                  {property.name}
                </option>
              ))}
            </SelectField>
          ) : null}
          <SelectField
            label={MESSAGES.maintenanceStatusLabel}
            onChange={setStatusChoice}
            value={statusChoice}
          >
            <option value={EVERYTHING}>
              {MESSAGES.maintenanceAllStatuses}
            </option>
            {MAINTENANCE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </SelectField>
        </div>
      </Panel>
      {state.status === 'loading' ? (
        <p role="status">{MESSAGES.loading}</p>
      ) : null}
      {state.status === 'failed' ? (
        <MaintenanceLoadFailure failure={state.failure} onRetry={retry} />
      ) : null}
      {records?.length === 0 ? (
        <p className="notice" role="status">
          {isUnfiltered
            ? MESSAGES.maintenanceEmpty
            : MESSAGES.maintenanceEmptyFiltered}
        </p>
      ) : null}
      {pending.length > 0 ? (
        <Panel title={MESSAGES.maintenancePendingTitle}>
          <p role="status">{pendingSentence(pending.length)}</p>
          <MaintenanceRows
            day={day}
            properties={properties}
            records={pending}
          />
        </Panel>
      ) : null}
      {closed.length > 0 ? (
        <Panel title={MESSAGES.maintenanceClosedTitle}>
          <MaintenanceRows day={day} properties={properties} records={closed} />
        </Panel>
      ) : null}
    </>
  );
}
