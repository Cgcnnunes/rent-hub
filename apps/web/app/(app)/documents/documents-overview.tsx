'use client';

import type { DocumentFile, DocumentStatus } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { AccessLevelEnum } from '@rent-hub/contracts';

import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import type { ApiResult } from '../../_lib/api';
import { getDocumentStatus, listDocuments } from '../../_lib/documents-api';
import { useDay } from '../contracts/contracts-shared';
import { useLoad } from '../properties/portfolio-shared';
import { PagePathEnum } from '../../_lib/paths';
import { SeparatorEnum } from '../../_lib/text';

import { DocumentRows } from './document-rows';
import {
  DocumentLoadFailure,
  KIND_LABELS,
  formatSize,
  loadRecords,
  recordLabel,
} from './documents-shared';
import type { Records } from './documents-shared';

interface Overview {
  documents: DocumentFile[];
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
  const [documents, status, records] = await Promise.all([
    listDocuments(accountId),
    getDocumentStatus(accountId),
    loadRecords(accountId, access, day),
  ]);

  if (!documents.ok) return documents;

  if (!status.ok) return status;

  if (!records.ok) return records;

  return {
    data: {
      documents: documents.data,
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

function Next({
  canUpload,
  status,
}: {
  canUpload: boolean;
  status: DocumentStatus;
}): ReactNode {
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
    <section className="next">
      <h2 className="panel__title">{MESSAGES.documentNextTitle}</h2>
      <p>{MESSAGES.documentNextText}</p>
      <div className="form__actions">
        <Link
          className="button button--primary"
          href={PagePathEnum.NEW_DOCUMENT}
        >
          {MESSAGES.documentNew}
        </Link>
      </div>
    </section>
  );
}

export function DocumentsOverview(): ReactNode {
  const { account } = useSession();

  const day = useDay();

  const { retry, state } = useLoad(account.id, () =>
    loadOverview(account.id, account.access, day),
  );

  const [message, setMessage] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);

  const canChange = account.access.documents === AccessLevelEnum.EDITOR;

  const overview = state.status === 'ready' ? state.data : null;

  const groups = overview ? groupsOf(overview) : [];

  return (
    <>
      <PageHeader
        description={MESSAGES.documentListDescription}
        title={MESSAGES.areaDocuments}
      />
      {overview ? (
        <Next canUpload={canChange} status={overview.status} />
      ) : null}
      <p className="form__status" role="status">
        {message}
      </p>
      <Panel title={MESSAGES.documentListTitle}>
        {state.status === 'loading' ? (
          <p role="status">{MESSAGES.loading}</p>
        ) : null}
        {state.status === 'failed' ? (
          <DocumentLoadFailure failure={state.failure} onRetry={retry} />
        ) : null}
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
        {overview && overview.status.usedBytes > 0 ? (
          <p className="records__text">
            {MESSAGES.documentUsage} {formatSize(overview.status.usedBytes)}.
          </p>
        ) : null}
      </Panel>
    </>
  );
}
