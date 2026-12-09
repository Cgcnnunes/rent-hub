'use client';

import type { DocumentFile } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { downloadDocument } from '../../_lib/documents-api';

import {
  documentFailure,
  documentSentence,
  downloadName,
  editDocumentPath,
  saveFile,
  useMoment,
} from './documents-shared';

/**
 * The documents of one record, each with a sentence that says what it is and
 * buttons with words. Downloading reports its outcome through the callbacks,
 * so the page shows one message at a time.
 */
export function DocumentRows({
  accountId,
  canChange,
  documents,
  onDownloaded,
  onFailed,
}: {
  accountId: string;
  canChange: boolean;
  documents: readonly DocumentFile[];
  onDownloaded: () => void;
  onFailed: (message: string) => void;
}): ReactNode {
  const moment = useMoment();

  const [busyId, setBusyId] = useState<string | null>(null);

  const download = async (document: DocumentFile): Promise<void> => {
    setBusyId(document.id);

    const result = await downloadDocument(accountId, document.id);

    setBusyId(null);

    if (!result.ok) {
      onFailed(documentFailure(result));

      return;
    }

    saveFile(result.data, downloadName(document));
    onDownloaded();
  };

  return (
    <ul className="records">
      {documents.map((document) => (
        <li className="records__item" key={document.id}>
          <div className="records__row records__row--wrap">
            <div>
              <p className="records__title">{document.name}</p>
              <p className="records__text">
                {documentSentence(document, moment)}
              </p>
            </div>
            <div className="records__actions">
              <button
                aria-label={`${MESSAGES.documentDownload} ${document.name}`}
                className="button"
                disabled={busyId !== null}
                onClick={() => void download(document)}
                type="button"
              >
                {MESSAGES.documentDownload}
              </button>
              {canChange ? (
                <Link
                  aria-label={`${MESSAGES.documentChange} ${document.name}`}
                  className="button"
                  href={editDocumentPath(document.id)}
                >
                  {MESSAGES.documentChange}
                </Link>
              ) : null}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
