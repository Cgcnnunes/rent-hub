'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { AccessLevelEnum } from '@rent-hub/contracts';

import { Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import type { ApiResult } from '../../_lib/api';
import { getDocumentStatus, listDocuments } from '../../_lib/documents-api';
import type { RecordReference } from '../../_lib/documents-api';
import { useLoad } from '../properties/portfolio-shared';

import { DocumentRows } from './document-rows';
import { DocumentLoadFailure, newDocumentPath } from './documents-shared';

type Documents = Awaited<ReturnType<typeof listDocuments>>;

type Listed = Extract<Documents, { ok: true }>['data'];

interface Attached {
  documents: Listed;
  uploadsAvailable: boolean;
}

async function loadAttached(
  accountId: string,
  record: RecordReference,
): Promise<ApiResult<Attached>> {
  const [documents, status] = await Promise.all([
    listDocuments(accountId, record),
    getDocumentStatus(accountId),
  ]);

  if (!documents.ok) return documents;

  if (!status.ok) return status;

  return {
    data: {
      documents: documents.data,
      uploadsAvailable: status.data.uploadsAvailable,
    },
    ok: true,
  };
}

function List({ record }: { record: RecordReference }): ReactNode {
  const { account } = useSession();

  const { retry, state } = useLoad(
    `${record.recordType}:${record.recordId}`,
    () => loadAttached(account.id, record),
  );

  const [message, setMessage] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);

  const canChange = account.access.documents === AccessLevelEnum.EDITOR;

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return <DocumentLoadFailure failure={state.failure} onRetry={retry} />;
  }

  const { documents, uploadsAvailable } = state.data;

  return (
    <>
      {error ? (
        <p className="notice notice--danger" role="alert">
          {error}
        </p>
      ) : null}
      <p className="form__status" role="status">
        {message}
      </p>
      {documents.length === 0 ? (
        <p className="notice">{MESSAGES.documentRecordEmpty}</p>
      ) : (
        <DocumentRows
          accountId={account.id}
          canChange={canChange}
          documents={documents}
          onDownloaded={() => {
            setError(null);
            setMessage(MESSAGES.documentDownloaded);
          }}
          onFailed={(text) => {
            setMessage(null);
            setError(text);
          }}
        />
      )}
      {canChange && uploadsAvailable ? (
        <div className="form__actions">
          <Link className="button" href={newDocumentPath(record)}>
            {MESSAGES.documentRecordAdd}
          </Link>
        </div>
      ) : null}
      {canChange && !uploadsAvailable ? (
        <p className="records__text">{MESSAGES.documentUnavailableTitle}.</p>
      ) : null}
    </>
  );
}

// The documents of one property, contract, or expense, shown on that record's own page.
export function RecordDocuments({
  record,
}: {
  record: RecordReference;
}): ReactNode {
  const { account } = useSession();

  if (account.access.documents === AccessLevelEnum.NO_ACCESS) return null;

  return (
    <Panel title={MESSAGES.areaDocuments}>
      <List record={record} />
    </Panel>
  );
}
