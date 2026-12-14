'use client';

import {
  AccessLevelEnum,
  DocumentLetterTypeEnum,
  DocumentRecordTypeEnum,
} from '@rent-hub/contracts';
import type { DocumentFile } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { useSession } from '../../_components';
import type { ApiResult, LetterReference } from '../../_lib';
import { getDocumentStatus, listDocuments } from '../../_lib';
import { useLoad } from '../properties';
import type { Load } from '../properties';

import { DocumentRows } from './document-rows';
import { DocumentLoadFailure, newLetterPath } from './documents-shared';

const NO_LETTERS: ContractLetters = { canAdd: false, documents: [] };

export interface ContractLetters {
  canAdd: boolean;
  documents: DocumentFile[];
}

export interface LoadedLetters {
  retry: () => void;
  state: Load<ContractLetters>;
}

/** The letter that announced the end of a contract. */
export const NON_RENEWAL_LETTER: LetterReference = {
  letterType: DocumentLetterTypeEnum.NON_RENEWAL,
  rentChangeId: null,
};

export function rentChangeLetter(rentChangeId: string): LetterReference {
  return { letterType: DocumentLetterTypeEnum.RENT_CHANGE, rentChangeId };
}

async function loadLetters(
  accountId: string,
  contractId: string,
  canChange: boolean,
): Promise<ApiResult<ContractLetters>> {
  const [documents, status] = await Promise.all([
    listDocuments(accountId, {
      recordId: contractId,
      recordType: DocumentRecordTypeEnum.CONTRACT,
    }),
    getDocumentStatus(accountId),
  ]);

  if (!documents.ok) return documents;

  if (!status.ok) return status;

  return {
    data: {
      canAdd: canChange && status.data.uploadsAvailable,
      documents: documents.data.filter((document) => document.letterType !== null),
    },
    ok: true,
  };
}

/**
 * The letters kept for a contract. Nothing is asked of the API while the contract has announced
 * nothing, or when the person may not see its documents.
 */
export function useLetters(contractId: string, hasAnnounced: boolean): LoadedLetters {
  const { account } = useSession();

  const { contracts, documents } = account.access;

  const isNeeded =
    hasAnnounced &&
    contracts !== AccessLevelEnum.NO_ACCESS &&
    documents !== AccessLevelEnum.NO_ACCESS;

  const { retry, state } = useLoad(`${contractId}:${String(isNeeded)}`, () =>
    isNeeded
      ? loadLetters(account.id, contractId, documents === AccessLevelEnum.EDITOR)
      : Promise.resolve({ data: NO_LETTERS, ok: true }),
  );

  return { retry, state };
}

export function LettersFailure({ letters }: { letters: LoadedLetters }): ReactNode {
  return letters.state.status === 'failed' ? (
    <DocumentLoadFailure failure={letters.state.failure} onRetry={letters.retry} />
  ) : null;
}

function lettersFor(letters: LoadedLetters, letter: LetterReference): DocumentFile[] {
  return letters.state.status === 'ready'
    ? letters.state.data.documents.filter(
        (document) =>
          document.letterType === letter.letterType &&
          document.rentChangeId === letter.rentChangeId,
      )
    : [];
}

/** Whether a letter can be saved now: the person may, uploads work, and none is kept yet. */
function isMissing(letters: LoadedLetters, letter: LetterReference): boolean {
  return (
    letters.state.status === 'ready' &&
    letters.state.data.canAdd &&
    lettersFor(letters, letter).length === 0
  );
}

/** Asks, right after something was announced, whether to keep the letter that announced it. */
export function LetterQuestion({
  contractId,
  isBoxed = false,
  letter,
  letters,
  onLater,
}: {
  contractId: string;
  // In a box of its own, where no other box is around it.
  isBoxed?: boolean;
  letter: LetterReference;
  letters: LoadedLetters;
  onLater: () => void;
}): ReactNode {
  if (!isMissing(letters, letter)) return null;

  const question = (
    <>
      <h3 className="next__headline">{MESSAGES.letterQuestion}</h3>
      <p>{MESSAGES.letterQuestionText}</p>
      <div className="form__actions">
        <Link className="button button--primary" href={newLetterPath(contractId, letter)}>
          {MESSAGES.letterSave}
        </Link>
        <button className="button" onClick={onLater} type="button">
          {MESSAGES.letterLater}
        </button>
      </div>
    </>
  );

  return isBoxed ? <section className="next">{question}</section> : question;
}

/** The letter that announced something, or the button that saves it. */
export function LetterRows({
  about,
  contractId,
  isOffered = true,
  letter,
  letters,
  onDownloaded,
  onFailed,
}: {
  // What the letter announced, for a person who hears the button without seeing what is around it.
  about?: string;
  contractId: string;
  // Whether saving a letter still makes sense, as it does not for a change that was cancelled.
  isOffered?: boolean;
  letter: LetterReference;
  letters: LoadedLetters;
  onDownloaded: () => void;
  onFailed: (message: string) => void;
}): ReactNode {
  const { account } = useSession();

  const documents = lettersFor(letters, letter);

  if (documents.length > 0) {
    return (
      <DocumentRows
        accountId={account.id}
        canChange={false}
        documents={documents}
        onDownloaded={onDownloaded}
        onFailed={onFailed}
      />
    );
  }

  return isOffered && isMissing(letters, letter) ? (
    <div className="form__actions">
      <Link
        aria-label={about === undefined ? undefined : `${MESSAGES.letterSave}: ${about}`}
        className="button"
        href={newLetterPath(contractId, letter)}
      >
        {MESSAGES.letterSave}
      </Link>
    </div>
  ) : null;
}
