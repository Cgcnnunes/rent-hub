'use client';

import type { AreaAccess, DocumentFile, DocumentStatus } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { AccessLevelEnum } from '@rent-hub/contracts';

import { FormError, NextStep, PageHeader, Panel, useSession } from '../../_components';
import type { ApiResult } from '../../_lib';
import {
  DOCUMENT_PAGE_SIZE,
  PagePathEnum,
  SeparatorEnum,
  getDocumentStatus,
  listDocumentPage,
} from '../../_lib';
import { useDay } from '../contracts';
import { LoadPending, useLoad } from '../properties';

import { DocumentRows } from './document-rows';
import {
  DocumentLoadFailure,
  KIND_LABELS,
  RECORD_TYPES,
  canSee,
  documentFailure,
  formatSize,
  loadRecords,
  recordLabel,
} from './documents-shared';
import type { Records } from './documents-shared';

interface Overview {
  documents: DocumentFile[];
  nextCursor: string | null;
  records: Records;
  status: DocumentStatus;
}

interface Group {
  documents: DocumentFile[];
  key: string;
  kind: string;
  label: string;
}

async function loadOverview(
  accountId: string,
  access: Parameters<typeof loadRecords>[1],
  day: Parameters<typeof loadRecords>[2],
): Promise<ApiResult<Overview>> {
  const [page, status, records] = await Promise.all([
    listDocumentPage(accountId, null),
    getDocumentStatus(accountId),
    loadRecords(accountId, access, day),
  ]);

  if (!page.ok) return page;

  if (!status.ok) return status;

  if (!records.ok) return records;

  return {
    data: {
      ...page.data,
      records: records.data,
      status: status.data,
    },
    ok: true,
  };
}

// One group for each record, in the order of its newest document.
function groupsOf(overview: Overview): Group[] {
  const groups = new Map<string, Group>();

  for (const document of overview.documents) {
    const key = `${document.recordType}${SeparatorEnum.KEY}${document.recordId}`;

    const group = groups.get(key) ?? {
      documents: [],
      key,
      kind: KIND_LABELS[document.recordType],
      label: recordLabel(overview.records, document),
    };

    group.documents.push(document);
    groups.set(key, group);
  }

  return [...groups.values()];
}

function Next({ canUpload, status }: { canUpload: boolean; status: DocumentStatus }): ReactNode {
  if (!status.uploadsAvailable) {
    return (
      <section className="next">
        <h2 className="panel__title">{MESSAGES.documentUnavailableTitle}</h2>
        <p>{MESSAGES.documentUnavailableText}</p>
      </section>
    );
  }

  if (!canUpload) return null;

  return (
    <NextStep
      href={PagePathEnum.NEW_DOCUMENT}
      label={MESSAGES.documentNew}
      text={MESSAGES.documentNextText}
      title={MESSAGES.documentNextTitle}
    />
  );
}

/**
 * How much of the list is shown, and the button that adds to it. The total counts every document of
 * the account, so it is left out for a member who cannot see all of them.
 */
function MoreDocuments({
  access,
  busy,
  error,
  onMore,
  overview,
}: {
  access: AreaAccess;
  busy: boolean;
  error: string | null;
  onMore: (cursor: string) => void;
  overview: Overview;
}): ReactNode {
  const { documents, nextCursor, status } = overview;

  if (nextCursor === null && documents.length <= DOCUMENT_PAGE_SIZE) return null;

  const total = RECORD_TYPES.every((type) => canSee(access, type))
    ? ` ${MESSAGES.documentShowingOf} ${String(status.documentCount)}`
    : '';

  return (
    <>
      <p className="records__text" role="status">
        {MESSAGES.documentShowing} {documents.length}
        {total} {MESSAGES.documentShowingUnit}
      </p>
      <FormError message={error} />
      {nextCursor === null ? null : (
        <div className="form__actions">
          <button
            className="button"
            disabled={busy}
            onClick={() => onMore(nextCursor)}
            type="button"
          >
            {busy ? MESSAGES.activityMoreLoading : MESSAGES.documentMore}
          </button>
        </div>
      )}
    </>
  );
}

export function DocumentsOverview(): ReactNode {
  const { account } = useSession();

  const day = useDay();

  const { retry, setData, state } = useLoad(account.id, () =>
    loadOverview(account.id, account.access, day),
  );

  const [message, setMessage] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);

  const [loadingMore, setLoadingMore] = useState(false);

  const [moreError, setMoreError] = useState<string | null>(null);

  const canChange = account.access.documents === AccessLevelEnum.EDITOR;

  const overview = state.status === 'ready' ? state.data : null;

  const groups = overview ? groupsOf(overview) : [];

  const showMore = async (shown: Overview, cursor: string): Promise<void> => {
    setLoadingMore(true);
    setMoreError(null);

    const page = await listDocumentPage(account.id, cursor);

    setLoadingMore(false);

    if (page.ok) {
      setData({
        ...shown,
        documents: [...shown.documents, ...page.data.documents],
        nextCursor: page.data.nextCursor,
      });
    } else setMoreError(documentFailure(page));
  };

  return (
    <>
      <PageHeader description={MESSAGES.documentListDescription} title={MESSAGES.areaDocuments} />
      {overview ? <Next canUpload={canChange} status={overview.status} /> : null}
      <p className="form__status" role="status">
        {message}
      </p>
      <Panel title={MESSAGES.documentListTitle}>
        {state.status === 'ready' ? null : (
          <LoadPending failure={DocumentLoadFailure} onRetry={retry} state={state} />
        )}
        {error ? (
          <p className="notice notice--danger" role="alert">
            {error}
          </p>
        ) : null}
        {overview && groups.length === 0 ? (
          <p className="notice">{MESSAGES.documentEmpty}</p>
        ) : null}
        {groups.map((group) => (
          <section className="group" key={group.key}>
            <h3 className="group__title">
              {group.label} <span className="group__kind">· {group.kind}</span>
            </h3>
            <DocumentRows
              accountId={account.id}
              canChange={canChange}
              documents={group.documents}
              onDownloaded={() => {
                setError(null);
                setMessage(MESSAGES.documentDownloaded);
              }}
              onFailed={(text) => {
                setMessage(null);
                setError(text);
              }}
            />
          </section>
        ))}
        {overview ? (
          <MoreDocuments
            access={account.access}
            busy={loadingMore}
            error={moreError}
            onMore={(cursor) => void showMore(overview, cursor)}
            overview={overview}
          />
        ) : null}
        {overview && overview.status.usedBytes > 0 ? (
          <p className="records__text">
            {MESSAGES.documentUsage} {formatSize(overview.status.usedBytes)}.
          </p>
        ) : null}
      </Panel>
    </>
  );
}
