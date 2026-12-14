'use client';

import {
  AccessLevelEnum,
  DocumentLetterTypeEnum,
  DocumentRecordTypeEnum,
  IDENTIFIER_PATTERN,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { PageHeader, Panel, useSession } from '../../_components';
import type { LetterReference } from '../../_lib';
import {
  PageParameterEnum,
  getDocumentStatus,
  letterTypeOf,
  mediaTypeOf,
  uploadDocument,
} from '../../_lib';
import { viewContractPath } from '../contracts';
import { QuestionPanel, viewRentPath } from '../payments';
import { LoadPending, useLoad } from '../properties';

import { DocumentLoadFailure, SavingDocument, useSaving } from './documents-shared';
import { FileField, UploadSteps, UploadsUnavailable, fileProblem } from './upload-steps';

interface AskedLetter {
  contractId: string;
  letter: LetterReference;
}

/** The letter that the address asks for, or null when it asks for an ordinary document. */
function askedLetter(parameters: URLSearchParams): AskedLetter | null {
  const contractId = parameters.get(PageParameterEnum.RECORD_ID);

  const letterType = letterTypeOf(parameters.get(PageParameterEnum.LETTER_TYPE));

  const rentChangeId = parameters.get(PageParameterEnum.RENT_CHANGE_ID);

  if (!letterType || contractId === null || !IDENTIFIER_PATTERN.test(contractId)) return null;

  return { contractId, letter: { letterType, rentChangeId } };
}

/** Saves the letter with one question, because its contract and its name are already known. */
function LetterForm({ contractId, letter }: AskedLetter): ReactNode {
  const { account } = useSession();

  const router = useRouter();

  const [file, setFile] = useState<File | null>(null);

  const { busy, error, saved, send, setError } = useSaving();

  const isNonRenewal = letter.letterType === DocumentLetterTypeEnum.NON_RENEWAL;

  const name = isNonRenewal ? MESSAGES.letterNonRenewalName : MESSAGES.letterRentChangeName;

  const back = isNonRenewal
    ? { href: viewContractPath(contractId), label: MESSAGES.letterBackToContract }
    : { href: viewRentPath(contractId), label: MESSAGES.letterBackToRent };

  const save = async (): Promise<void> => {
    const mediaType = file ? mediaTypeOf(file.type) : null;

    const problem = fileProblem(file);

    if (problem || !file || !mediaType) {
      setError(problem);

      return;
    }

    const record = { recordId: contractId, recordType: DocumentRecordTypeEnum.CONTRACT };

    await send(uploadDocument(account.id, file, mediaType, name, record, letter));
  };

  if (busy && file) return <SavingDocument fileName={file.name} />;

  if (saved) {
    return (
      <Panel title={MESSAGES.letterSaved}>
        <p>
          {MESSAGES.letterSavedText} <strong>{name}</strong>.
        </p>
        <div className="form__actions">
          <Link className="button button--primary" href={back.href}>
            {back.label}
          </Link>
        </div>
      </Panel>
    );
  }

  return (
    <QuestionPanel
      busy={busy}
      error={error}
      onBack={() => router.push(back.href)}
      onSubmit={() => void save()}
      submitLabel={MESSAGES.letterSave}
      title={MESSAGES.letterFileQuestion}
    >
      <FileField
        file={file}
        onChoose={(chosen) => {
          setFile(chosen);
          setError(null);
        }}
      />
    </QuestionPanel>
  );
}

function LetterUpload({ contractId, letter }: AskedLetter): ReactNode {
  const { account } = useSession();

  const { retry, state } = useLoad(account.id, () => getDocumentStatus(account.id));

  const canUpload = account.access.documents === AccessLevelEnum.EDITOR;

  const status = state.status === 'ready' ? state.data : null;

  return (
    <>
      <PageHeader description={MESSAGES.letterDescription} title={MESSAGES.letterSave} />
      {state.status === 'ready' ? null : (
        <LoadPending failure={DocumentLoadFailure} onRetry={retry} state={state} />
      )}
      {status && !status.uploadsAvailable ? <UploadsUnavailable /> : null}
      {status?.uploadsAvailable && !canUpload ? (
        <p className="notice">{MESSAGES.portfolioErrorForbidden}</p>
      ) : null}
      {status?.uploadsAvailable && canUpload ? (
        <LetterForm contractId={contractId} letter={letter} />
      ) : null}
    </>
  );
}

// The page that saves a document, which asks less when the document is a letter of a contract.
export function NewDocument(): ReactNode {
  const asked = askedLetter(new URLSearchParams(useSearchParams()));

  return asked ? <LetterUpload {...asked} /> : <UploadSteps />;
}
