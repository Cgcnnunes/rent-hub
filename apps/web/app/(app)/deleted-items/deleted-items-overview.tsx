'use client';

import { ErrorCodeEnum } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import { FormError, PageHeader, Panel, useActionStatus, useSession } from '../../_components';
import { SeparatorEnum, listDeletedItems, restoreDeletedItem } from '../../_lib';
import { useDay } from '../contracts';
import { LoadPending, useLoad } from '../properties';

import {
  DeletedItemsLoadFailure,
  deletedItemsFailure,
  deletedRecords,
  isSameRecord,
  timeLeft,
  urgentTitle,
} from './deleted-items-shared';
import type { DeletedRecord } from './deleted-items-shared';

// The refusals that mean the list no longer matches what the account holds.
const STALE_LIST_CODES: readonly string[] = [ErrorCodeEnum.NOT_FOUND, ErrorCodeEnum.PARENT_DELETED];

interface RecordProps {
  busy: boolean;
  onRecover: (record: DeletedRecord) => void;
  record: DeletedRecord;
}

// The recoverable record that disappears first, when there is little time left.
function UrgentRecord({ busy, onRecover, record }: RecordProps): ReactNode {
  return (
    <section className="next">
      <h2 className="panel__title">{urgentTitle(record.daysLeft)}</h2>
      <p className="next__headline">{`${record.kind}: ${record.name}`}</p>
      <p>{`${MESSAGES.deletedNextOn} ${record.purgedOn} ${MESSAGES.deletedNextGone}`}</p>
      <div className="form__actions">
        <button
          aria-label={`${MESSAGES.deletedRecover}: ${record.name}`}
          className="button button--primary"
          disabled={busy}
          onClick={() => onRecover(record)}
          type="button"
        >
          {MESSAGES.deletedRecover}
        </button>
      </div>
    </section>
  );
}

// Why the record cannot be recovered now; nothing when it can.
function RecoveryObstacle({ record }: { record: DeletedRecord }): ReactNode {
  if (!record.mayChange) return <p className="records__text">{MESSAGES.deletedViewOnly}</p>;

  return record.blockedBy === null ? null : (
    <p className="records__text">{`${MESSAGES.deletedParentFirst} ${record.blockedBy}.`}</p>
  );
}

function RecordRow({ busy, onRecover, record }: RecordProps): ReactNode {
  const left = timeLeft(record.daysLeft);

  return (
    <li className="records__item">
      <div className="records__row records__row--wrap">
        <div>
          <p className="records__title">{record.name}</p>
          <p className="records__text">
            {`${record.kind}${SeparatorEnum.LABEL}${MESSAGES.deletedOn} ${record.deletedOn}`}
          </p>
          {record.urgent ? (
            <p>
              <span className="badge badge--danger">{`${MESSAGES.deletedUrgent} ${left}`}</span>
            </p>
          ) : (
            <p className="records__text">
              {`${MESSAGES.deletedUntil} ${record.purgedOn} (${left})`}
            </p>
          )}
          <RecoveryObstacle record={record} />
        </div>
        {record.canRecover ? (
          <button
            aria-label={`${MESSAGES.deletedRecover}: ${record.name}`}
            className="button"
            disabled={busy}
            onClick={() => onRecover(record)}
            type="button"
          >
            {MESSAGES.deletedRecover}
          </button>
        ) : null}
      </div>
    </li>
  );
}

// Says what was recovered and takes the focus, because the button that was pressed is gone.
function RecoveredNotice({ name }: { name: string }): ReactNode {
  const notice = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (name) notice.current?.focus();
  }, [name]);

  return (
    <div className={name ? 'notice' : undefined} ref={notice} role="status" tabIndex={-1}>
      {name ? (
        <>
          <p className="records__title">{`${MESSAGES.deletedRecovered} ${name}`}</p>
          <p>{MESSAGES.deletedRecoveredNote}</p>
        </>
      ) : null}
    </div>
  );
}

export function DeletedItemsOverview(): ReactNode {
  const { account, preferences } = useSession();

  const day = useDay();

  const { busy, error, setBusy, setError, setStatus, status } = useActionStatus();

  const { retry, setData, state } = useLoad(account.id, () => listDeletedItems(account.id));

  const items = state.status === 'ready' ? state.data : null;

  const records = deletedRecords(items ?? [], {
    access: account.access,
    day,
    timeZone: preferences.timeZone,
  });

  const urgent = records.find((record) => record.urgent && record.canRecover);

  const others = records.filter((record) => record !== urgent);

  const recover = (record: DeletedRecord) => {
    setBusy(true);
    setError(null);
    setStatus('');

    void restoreDeletedItem(account.id, record.item).then((result) => {
      setBusy(false);

      if (result.ok) {
        setData((items ?? []).filter((item) => !isSameRecord(item, record.item)));
        setStatus(record.name);

        return;
      }

      if (STALE_LIST_CODES.includes(result.code)) retry();

      setError(deletedItemsFailure(result));
    });
  };

  const actions = { busy, onRecover: recover };

  return (
    <>
      <PageHeader description={MESSAGES.deletedDescription} title={MESSAGES.navDeletedItems} />
      <RecoveredNotice name={status} />
      <FormError message={error} />
      {state.status === 'ready' ? null : (
        <LoadPending failure={DeletedItemsLoadFailure} onRetry={retry} state={state} />
      )}
      {items?.length === 0 ? <p className="notice">{MESSAGES.deletedEmpty}</p> : null}
      {urgent ? <UrgentRecord record={urgent} {...actions} /> : null}
      {others.length > 0 ? (
        <Panel title={urgent ? MESSAGES.deletedOthersTitle : MESSAGES.deletedListTitle}>
          <ul className="records">
            {others.map((record) => (
              <RecordRow
                key={`${record.item.resourceType}${SeparatorEnum.KEY}${record.item.resourceId}`}
                record={record}
                {...actions}
              />
            ))}
          </ul>
        </Panel>
      ) : null}
    </>
  );
}
