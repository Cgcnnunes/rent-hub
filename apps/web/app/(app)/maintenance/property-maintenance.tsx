'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AccessLevelEnum } from '@rent-hub/contracts';

import { Panel, useSession } from '../../_components';
import { NO_MAINTENANCE_FILTERS, listMaintenance } from '../../_lib';
import { useDay } from '../contracts';
import { useLoad } from '../properties';

import {
  MaintenanceLoadFailure,
  MaintenanceRows,
  newMaintenancePath,
} from './maintenance-shared';

function List({
  canAdd,
  propertyId,
}: {
  canAdd: boolean;
  propertyId: string;
}): ReactNode {
  const { account } = useSession();

  const day = useDay();

  const { retry, state } = useLoad(propertyId, () =>
    listMaintenance(account.id, { ...NO_MAINTENANCE_FILTERS, propertyId }),
  );

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return <MaintenanceLoadFailure failure={state.failure} onRetry={retry} />;
  }

  return (
    <>
      {state.data.length === 0 ? (
        <p className="notice">{MESSAGES.maintenanceRecordEmpty}</p>
      ) : (
        <MaintenanceRows day={day} properties={null} records={state.data} />
      )}
      {account.access.maintenance === AccessLevelEnum.EDITOR && canAdd ? (
        <div className="form__actions">
          <Link className="button" href={newMaintenancePath(propertyId)}>
            {MESSAGES.maintenanceAddHere}
          </Link>
        </div>
      ) : null}
    </>
  );
}

// Every maintenance record of one property, shown on the property's own page. An archived property accepts no new record.
export function PropertyMaintenance({
  canAdd,
  propertyId,
}: {
  canAdd: boolean;
  propertyId: string;
}): ReactNode {
  const { account } = useSession();

  if (account.access.maintenance === AccessLevelEnum.NO_ACCESS) return null;

  return (
    <Panel title={MESSAGES.areaMaintenance}>
      <List canAdd={canAdd} propertyId={propertyId} />
    </Panel>
  );
}
