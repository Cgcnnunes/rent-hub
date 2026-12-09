'use client';

import type { PropertyDetail } from '@rent-hub/contracts';
import { LOCALE, MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { AccessLevelEnum } from '@rent-hub/contracts';

import { ConfirmDialog } from '../../_components/confirm-dialog';
import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import { RecordDocuments } from '../documents/record-documents';
import { PropertyExpenses } from '../expenses/property-expenses';
import { PropertyMaintenance } from '../maintenance/property-maintenance';
import {
  deleteProperty,
  getProperty,
  setPropertyArchived,
} from '../../_lib/portfolio-api';
import { PagePathEnum } from '../../_lib/paths';
import { DangerousActionEnum } from '../../_lib/text';

import {
  LoadFailure,
  TYPE_LABELS,
  editPropertyPath,
  portfolioFailure,
  useLoad,
  useRecordId,
} from './portfolio-shared';
import { RoomsPanel } from './rooms-panel';
import { TenantsPanel } from './tenants-panel';

type Action =
  typeof DangerousActionEnum.ARCHIVE | typeof DangerousActionEnum.DELETE;

function BackToList(): ReactNode {
  return (
    <p>
      <Link className="link" href={PagePathEnum.PROPERTIES}>
        {MESSAGES.portfolioBackToList}
      </Link>
    </p>
  );
}

function street(property: PropertyDetail): string {
  const line = [property.address, property.buildingNumber]
    .filter((entry) => entry !== null)
    .join(' ');

  return property.floorDoor ? `${line}, ${property.floorDoor}` : line;
}

function Details({ property }: { property: PropertyDetail }): ReactNode {
  const entries = [
    { label: MESSAGES.portfolioDetailAddress, value: street(property) },
    { label: MESSAGES.portfolioPostalCodeLabel, value: property.postalCode },
    { label: MESSAGES.portfolioColumnLocality, value: property.locality },
    {
      label: MESSAGES.portfolioColumnType,
      value: property.type ? TYPE_LABELS[property.type] : null,
    },
    {
      label: MESSAGES.portfolioDetailBedrooms,
      value: property.bedrooms === null ? null : String(property.bedrooms),
    },
    {
      label: MESSAGES.portfolioDetailArea,
      value:
        property.areaSquareMeters === null
          ? null
          : `${property.areaSquareMeters.toLocaleString(LOCALE)} ${MESSAGES.portfolioAreaUnit}`,
    },
    { label: MESSAGES.portfolioDetailNotes, value: property.notes },
  ];

  return (
    <dl className="preview">
      {entries.map((entry) => (
        <div key={entry.label}>
          <dt>{entry.label}</dt>
          <dd>{entry.value ?? MESSAGES.portfolioNotIndicated}</dd>
        </div>
      ))}
    </dl>
  );
}

function Loaded({ propertyId }: { propertyId: string }): ReactNode {
  const { account } = useSession();

  const router = useRouter();

  const { retry, setData, state } = useLoad(`${account.id}:${propertyId}`, () =>
    getProperty(account.id, propertyId),
  );

  const [action, setAction] = useState<Action | null>(null);

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const [status, setStatus] = useState('');

  if (state.status !== 'ready') {
    return (
      <>
        <PageHeader
          description={MESSAGES.portfolioPropertyDescription}
          title={MESSAGES.areaProperties}
        />
        <Panel title={MESSAGES.portfolioDetailsTitle}>
          {state.status === 'loading' ? (
            <p role="status">{MESSAGES.loading}</p>
          ) : (
            <LoadFailure failure={state.failure} onRetry={retry} />
          )}
        </Panel>
        <BackToList />
      </>
    );
  }

  const property = state.data;

  const isActive = property.archivedAt === null;

  const isEditor = account.access.properties === AccessLevelEnum.EDITOR;

  const stop = (): void => {
    setAction(null);

    setError(null);
  };

  const archive = (archived: boolean): void => {
    setBusy(true);

    setError(null);

    void setPropertyArchived(account.id, propertyId, archived).then(
      (result) => {
        setBusy(false);

        if (!result.ok) {
          setError(portfolioFailure(result));

          return;
        }

        setData(result.data);

        setAction(null);

        setStatus(
          archived
            ? MESSAGES.portfolioArchivedDone
            : MESSAGES.portfolioUnarchivedDone,
        );
      },
    );
  };

  const remove = (): void => {
    setBusy(true);

    setError(null);

    void deleteProperty(account.id, propertyId).then((result) => {
      if (result.ok) {
        router.push(PagePathEnum.PROPERTIES);

        return;
      }

      setBusy(false);

      setError(portfolioFailure(result));
    });
  };

  return (
    <>
      <PageHeader
        actions={
          isEditor && isActive ? (
            <Link
              className="button button--primary"
              href={editPropertyPath(propertyId)}
            >
              {MESSAGES.portfolioEdit}
            </Link>
          ) : undefined
        }
        description={MESSAGES.portfolioPropertyDescription}
        title={property.name}
      />
      <p className="form__status" role="status">
        {status}
      </p>
      {isActive ? null : (
        <p className="notice">{MESSAGES.portfolioArchivedNotice}</p>
      )}
      {action === null && error ? (
        <p className="notice notice--danger" role="alert">
          {error}
        </p>
      ) : null}
      <Panel title={MESSAGES.portfolioDetailsTitle}>
        <Details property={property} />
        {isEditor ? (
          <div className="form__actions">
            {isActive ? (
              <>
                <button
                  className="button"
                  onClick={() => {
                    setError(null);

                    setAction(DangerousActionEnum.ARCHIVE);
                  }}
                  type="button"
                >
                  {MESSAGES.portfolioArchive}
                </button>
                <button
                  className="button button--danger"
                  onClick={() => {
                    setError(null);

                    setAction(DangerousActionEnum.DELETE);
                  }}
                  type="button"
                >
                  {MESSAGES.portfolioDelete}
                </button>
              </>
            ) : (
              <button
                className="button button--primary"
                disabled={busy}
                onClick={() => archive(false)}
                type="button"
              >
                {MESSAGES.portfolioUnarchive}
              </button>
            )}
          </div>
        ) : null}
      </Panel>
      <RoomsPanel
        accountId={account.id}
        announce={setStatus}
        canEdit={isEditor && isActive}
        onRooms={(rooms) =>
          setData({ ...property, roomCount: rooms.length, rooms })
        }
        propertyId={propertyId}
        rooms={property.rooms}
      />
      {account.access.tenants === AccessLevelEnum.NO_ACCESS ? (
        <Panel title={MESSAGES.portfolioTenantsTitle}>
          <p className="notice">{MESSAGES.portfolioTenantsHidden}</p>
        </Panel>
      ) : (
        <TenantsPanel
          accountId={account.id}
          announce={setStatus}
          canAdd={account.access.tenants === AccessLevelEnum.EDITOR && isActive}
          propertyId={propertyId}
        />
      )}
      <PropertyExpenses canAdd={isActive} propertyId={propertyId} />
      <PropertyMaintenance canAdd={isActive} propertyId={propertyId} />
      <RecordDocuments
        record={{ recordId: propertyId, recordType: 'property' }}
      />
      <BackToList />
      <ConfirmDialog
        busy={busy}
        confirmLabel={
          action === DangerousActionEnum.DELETE
            ? MESSAGES.portfolioDeleteTitle
            : MESSAGES.portfolioArchiveTitle
        }
        description={
          action === DangerousActionEnum.DELETE
            ? MESSAGES.portfolioDeleteConfirm
            : MESSAGES.portfolioArchiveConfirm
        }
        error={action === null ? null : error}
        onCancel={stop}
        onConfirm={
          action === DangerousActionEnum.DELETE ? remove : () => archive(true)
        }
        open={action !== null}
        title={
          action === DangerousActionEnum.DELETE
            ? MESSAGES.portfolioDeleteTitle
            : MESSAGES.portfolioArchiveTitle
        }
      />
    </>
  );
}

export function PropertyView(): ReactNode {
  const propertyId = useRecordId();

  if (!propertyId) {
    return (
      <>
        <PageHeader
          description={MESSAGES.portfolioPropertyDescription}
          title={MESSAGES.areaProperties}
        />
        <p className="notice">{MESSAGES.portfolioMissingRecord}</p>
        <BackToList />
      </>
    );
  }

  return <Loaded key={propertyId} propertyId={propertyId} />;
}
