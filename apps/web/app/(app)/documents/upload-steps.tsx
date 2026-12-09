'use client';

import {
  AccessLevelEnum,
  DOCUMENT_MEDIA_TYPES,
  DOCUMENT_NAME_MAXIMUM_LENGTH,
  QueryParameterEnum,
} from '@rent-hub/contracts';
import type { DocumentRecordType } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';

import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import type { ApiResult } from '../../_lib/api';
import {
  getDocumentStatus,
  mediaTypeOf,
  recordTypeOf,
  uploadDocument,
} from '../../_lib/documents-api';
import { useDay } from '../contracts/contracts-shared';
import {
  QuestionPanel,
  RadioChoice,
  SelectField,
} from '../payments/rent-shared';
import { TextField, useLoad } from '../properties/portfolio-shared';
import { PagePathEnum } from '../../_lib/paths';

import {
  BELONGS_LABELS,
  BackToDocuments,
  DocumentLoadFailure,
  RECORD_QUESTIONS,
  RECORD_TYPES,
  canSee,
  documentFailure,
  formatSize,
  isAcceptedSize,
  isDocumentName,
  loadRecords,
  recordLabel,
} from './documents-shared';
import type { Records } from './documents-shared';

const FILE_STEP = 1;

const BELONGS_STEP = 2;

const NAME_STEP = 3;

const STEP_COUNT = 3;

const ACCEPTED_TYPES = DOCUMENT_MEDIA_TYPES.join(',');

interface Setup {
  records: Records;
  uploadsAvailable: boolean;
}

async function loadSetup(
  accountId: string,
  access: Parameters<typeof loadRecords>[1],
  day: Parameters<typeof loadRecords>[2],
): Promise<ApiResult<Setup>> {
  const [status, records] = await Promise.all([
    getDocumentStatus(accountId),
    loadRecords(accountId, access, day),
  ]);

  if (!status.ok) return status;

  if (!records.ok) return records;

  return {
    data: {
      records: records.data,
      uploadsAvailable: status.data.uploadsAvailable,
    },
    ok: true,
  };
}

function fileProblem(file: File | null): string | null {
  if (!file) return MESSAGES.documentFileRequired;

  if (!mediaTypeOf(file.type)) return MESSAGES.documentErrorType;

  if (file.size === 0) return MESSAGES.documentErrorContent;

  return isAcceptedSize(file.size) ? null : MESSAGES.documentErrorTooLarge;
}

function FileField({
  file,
  onChoose,
}: {
  file: File | null;
  onChoose: (file: File | null) => void;
}): ReactNode {
  const id = useId();

  const helpId = useId();

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {MESSAGES.documentFileLabel}
      </label>
      <input
        accept={ACCEPTED_TYPES}
        aria-describedby={helpId}
        className="input input--file"
        id={id}
        onChange={(event) => onChoose(event.target.files?.[0] ?? null)}
        type="file"
      />
      <p className="field__help" id={helpId}>
        {MESSAGES.documentFileHelp}
      </p>
      {file ? (
        <p>
          {MESSAGES.documentChosenFile} <strong>{file.name}</strong> (
          {formatSize(file.size)})
        </p>
      ) : null}
    </div>
  );
}

/**
 * Saves a document one question at a time: which file, what it belongs to, and
 * under which name. Nothing is sent before the last step.
 */
function Steps({
  accountId,
  first,
  records,
}: {
  accountId: string;
  first: { recordId: string | null; recordType: DocumentRecordType };
  records: Records;
}): ReactNode {
  const [step, setStep] = useState(FILE_STEP);

  const [file, setFile] = useState<File | null>(null);

  const [recordType, setRecordType] = useState(first.recordType);

  const [recordId, setRecordId] = useState(
    first.recordId ?? records[first.recordType][0]?.id ?? '',
  );

  const [name, setName] = useState('');

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const [saved, setSaved] = useState(false);

  const { account } = useSession();

  const router = useRouter();

  const kinds = RECORD_TYPES.filter((type) => canSee(account.access, type));

  const choices = records[recordType];

  const record = { recordId, recordType };

  const go = (next: number): void => {
    setError(null);
    setStep(next);
  };

  const choose = (chosen: File | null): void => {
    setFile(chosen);
    setError(null);

    if (chosen) setName(chosen.name.slice(0, DOCUMENT_NAME_MAXIMUM_LENGTH));
  };

  const changeKind = (kind: DocumentRecordType): void => {
    setRecordType(kind);
    setRecordId(records[kind][0]?.id ?? '');
    setError(null);
  };

  const afterFile = (): void => {
    const problem = fileProblem(file);

    if (problem) setError(problem);
    else go(BELONGS_STEP);
  };

  const afterBelongs = (): void => {
    if (!choices.some((choice) => choice.id === recordId)) {
      setError(MESSAGES.documentNoRecords);
    } else go(NAME_STEP);
  };

  const save = async (): Promise<void> => {
    const mediaType = file ? mediaTypeOf(file.type) : null;

    if (!file || !mediaType) {
      go(FILE_STEP);

      return;
    }

    if (!isDocumentName(name)) {
      setError(MESSAGES.documentNameInvalid);

      return;
    }

    setBusy(true);
    setError(null);

    const result = await uploadDocument(
      accountId,
      file,
      mediaType,
      name.trim(),
      record,
    );

    setBusy(false);

    if (result.ok) setSaved(true);
    else setError(documentFailure(result));
  };

  if (saved) {
    return (
      <Panel title={MESSAGES.documentSaved}>
        <p>
          <strong>{name.trim()}</strong>. {MESSAGES.documentSummaryBelongs}{' '}
          {recordLabel(records, record)}.
        </p>
        <div className="form__actions">
          <Link
            className="button button--primary"
            href={PagePathEnum.DOCUMENTS}
          >
            {MESSAGES.documentBackToList}
          </Link>
        </div>
      </Panel>
    );
  }

  if (step === FILE_STEP) {
    return (
      <QuestionPanel
        busy={busy}
        error={error}
        onBack={() => router.push(PagePathEnum.DOCUMENTS)}
        onSubmit={afterFile}
        step={FILE_STEP}
        submitLabel={MESSAGES.contractContinue}
        title={MESSAGES.documentStepFile}
        total={STEP_COUNT}
      >
        <FileField file={file} onChoose={choose} />
      </QuestionPanel>
    );
  }

  if (step === BELONGS_STEP) {
    return (
      <QuestionPanel
        backLabel={MESSAGES.contractBack}
        busy={busy}
        error={error}
        onBack={() => go(FILE_STEP)}
        onSubmit={afterBelongs}
        step={BELONGS_STEP}
        submitLabel={MESSAGES.contractContinue}
        title={MESSAGES.documentStepBelongs}
        total={STEP_COUNT}
      >
        <RadioChoice
          legend={MESSAGES.documentStepBelongs}
          onChange={changeKind}
          options={kinds.map((kind) => ({
            label: BELONGS_LABELS[kind],
            value: kind,
          }))}
          value={recordType}
        />
        {choices.length > 0 ? (
          <SelectField
            label={RECORD_QUESTIONS[recordType]}
            onChange={setRecordId}
            value={recordId}
          >
            {choices.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.label}
              </option>
            ))}
          </SelectField>
        ) : (
          <p className="notice">{MESSAGES.documentNoRecords}</p>
        )}
      </QuestionPanel>
    );
  }

  return (
    <QuestionPanel
      backLabel={MESSAGES.contractBack}
      busy={busy}
      error={error}
      onBack={() => go(BELONGS_STEP)}
      onSubmit={() => void save()}
      step={NAME_STEP}
      submitLabel={MESSAGES.documentNew}
      title={MESSAGES.documentStepName}
      total={STEP_COUNT}
    >
      <TextField
        help={MESSAGES.documentNameHelp}
        label={MESSAGES.documentNameLabel}
        maxLength={DOCUMENT_NAME_MAXIMUM_LENGTH}
        onChange={setName}
        value={name}
      />
      <p>
        {MESSAGES.documentChosenFile} <strong>{file?.name}</strong>
        <br />
        {MESSAGES.documentSummaryBelongs}{' '}
        <strong>{recordLabel(records, record)}</strong>
      </p>
    </QuestionPanel>
  );
}

export function UploadSteps(): ReactNode {
  const { account } = useSession();

  const parameters = useSearchParams();

  const day = useDay();

  const { retry, state } = useLoad(account.id, () =>
    loadSetup(account.id, account.access, day),
  );

  const canUpload = account.access.documents === AccessLevelEnum.EDITOR;

  const firstKind = RECORD_TYPES.find((type) => canSee(account.access, type));

  const asked = recordTypeOf(parameters.get(QueryParameterEnum.RECORD_TYPE));

  const askedId = parameters.get(QueryParameterEnum.RECORD_ID);

  const setup = state.status === 'ready' ? state.data : null;

  // A record named in the address is used only when it is one the person can choose.
  const preset =
    setup && asked && setup.records[asked].some((item) => item.id === askedId)
      ? { recordId: askedId, recordType: asked }
      : null;

  return (
    <>
      <PageHeader
        description={MESSAGES.documentNewDescription}
        title={MESSAGES.documentNew}
      />
      {state.status === 'loading' ? (
        <p role="status">{MESSAGES.loading}</p>
      ) : null}
      {state.status === 'failed' ? (
        <DocumentLoadFailure failure={state.failure} onRetry={retry} />
      ) : null}
      {setup && !setup.uploadsAvailable ? (
        <section className="next">
          <h2 className="panel__title">{MESSAGES.documentUnavailableTitle}</h2>
          <p>{MESSAGES.documentUnavailableText}</p>
        </section>
      ) : null}
      {setup && setup.uploadsAvailable && (!canUpload || !firstKind) ? (
        <p className="notice">{MESSAGES.portfolioErrorForbidden}</p>
      ) : null}
      {setup && setup.uploadsAvailable && canUpload && firstKind ? (
        <Steps
          accountId={account.id}
          first={preset ?? { recordId: null, recordType: firstKind }}
          records={setup.records}
        />
      ) : null}
      <BackToDocuments />
    </>
  );
}
