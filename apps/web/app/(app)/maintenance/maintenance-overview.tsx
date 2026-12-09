'use client';

import { AccessLevelEnum, MAINTENANCE_STATUSES } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { NextStep, PageHeader, Panel, useSession } from '../../_components';
import {
  EVERYTHING,
  PagePathEnum,
  SeparatorEnum,
  isSingular,
  listMaintenance,
  statusOf,
} from '../../_lib';
import type { MaintenanceFilters } from '../../_lib';
import { useDay } from '../contracts';
import { PropertyFilter, usePropertyChoice } from '../expenses';
import { SelectField } from '../payments';
import { LoadPending, useLoad } from '../properties';

import {
  MaintenanceLoadFailure,
  MaintenanceRows,
  STATUS_LABELS,
  isPending,
} from './maintenance-shared';

// Says how many pieces of work still need attention: "Há 2 trabalhos por tratar."
export function pendingSentence(count: number): string {
  const noun = isSingular(count)
    ? MESSAGES.maintenanceCountOne
    : MESSAGES.maintenanceCountMany;

  return `${MESSAGES.maintenanceCountStart} ${count} ${noun}.`;
}

export function MaintenanceOverview(): ReactNode {
  const { account } = useSession();

  const day = useDay();

  const [statusChoice, setStatusChoice] = useState(EVERYTHING);

  const choice = usePropertyChoice(account);

  const { properties, propertyId } = choice;

  const filters: MaintenanceFilters = {
    propertyId,
    status: statusOf(statusChoice),
  };

  const { retry, state } = useLoad(
    [account.id, propertyId, filters.status].join(SeparatorEnum.KEY),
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
        <NextStep
          href={PagePathEnum.NEW_MAINTENANCE}
          label={MESSAGES.maintenanceAdd}
          text={MESSAGES.maintenanceNextText}
          title={MESSAGES.maintenanceNextTitle}
        />
      ) : null}
      <Panel title={MESSAGES.expenseFilterTitle}>
        <div className="form">
          <PropertyFilter choice={choice} />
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
      {state.status === 'ready' ? null : (
        <LoadPending
          failure={MaintenanceLoadFailure}
          onRetry={retry}
          state={state}
        />
      )}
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
