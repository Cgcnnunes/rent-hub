'use client';

import {
  AccessLevelEnum,
  DOCUMENT_NAME_MAXIMUM_LENGTH,
} from '@rent-hub/contracts';
import type { DocumentFile, DocumentRecordType } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { ConfirmDialog } from '../../_components/confirm-dialog';
import { FormError } from '../../_components/fields';
import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import type { ApiResult } from '../../_lib/api';
import {
  deleteDocument,
  getDocument,
  updateDocument,
} from '../../_lib/documents-api';
import { useDay } from '../contracts/contracts-shared';
import { RadioChoice, SelectField } from '../payments/rent-shared';
import {
  TextField,
  useLoad,
  useRecordId,
} from '../properties/portfolio-shared';

import {
  BELONGS_LABELS,
  BackToDocuments,
  DocumentLoadFailure,
  RECORD_QUESTIONS,
  RECORD_TYPES,
  canSee,
  documentFailure,
  documentSentence,
  isDocumentName,
  loadRecords,
  recordLabel,
  useMoment,
} from './documents-shared';
import type { RecordOption, Records } from './documents-shared';

interface Editing {
  document: DocumentFile;
  records: Records;
}

async function loadEditing(
  accountId: string,
  documentId: string,
  access: Parameters<typeof loadRecords>[1],
  day: Parameters<typeof loadRecords>[2],
): Promise<ApiResult<Editing>> {
  const [document, records] = await Promise.all([
    getDocument(accountId, documentId),
    loadRecords(accountId, access, day),
  ]);

  if (!document.ok) return document;

  if (!records.ok) return records;

  return { data: { document: document.data, records: records.data }, ok: true };
}

// The record a document already belongs to stays a choice even when it is archived.
function choicesOf(
  records: Records,
  recordType: DocumentRecordType,
  document: DocumentFile,
): RecordOption[] {
  const choices = records[recordType];

  const isListed = choices.some((choice) => choice.id === document.recordId);

  return recordType !== document.recordType || isListed
    ? choices
    : [
        { id: document.recordId, label: recordLabel(records, document) },
        ...choices,
      ];
}

function Form({
  accountId,
  editing,
  onSaved,
}: {
  accountId: string;
  editing: Editing;
  onSaved: (document: DocumentFile) => void;
}): ReactNode {
  const { account } = useSession();

  const moment = useMoment();

  const { document, records } = editing;

  const [name, setName] = useState(document.name);

  const [recordType, setRecordType] = useState(document.recordType);

  const [recordId, setRecordId] = useState(document.recordId);

  const [error, setError] = useState<string | null>(null);

  const [message, setMessage] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const [confirming, setConfirming] = useState(false);

  const [deleted, setDeleted] = useState(false);

  const kinds = RECORD_TYPES.filter((type) => canSee(account.access, type));

  const choices = choicesOf(records, recordType, document);

  const changeKind = (kind: DocumentRecordType): void => {
    setRecordType(kind);
    setRecordId(choicesOf(records, kind, document)[0]?.id ?? '');
  };

  const save = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setMessage(null);

    if (!isDocumentName(name)) {
      setError(MESSAGES.documentNameInvalid);

      return;
    }

    if (!choices.some((choice) => choice.id === recordId)) {
      setError(MESSAGES.documentNoRecords);

      return;
    }

    setBusy(true);
    setError(null);

    const result = await updateDocument(accountId, document.id, {
      name: name.trim(),
      recordId,
      recordType,
    });

    setBusy(false);

    if (!result.ok) {
      setError(documentFailure(result));

      return;
    }

    onSaved(result.data);
    setMessage(MESSAGES.documentChanged);
  };

  const remove = async (): Promise<void> => {
    setBusy(true);
    setError(null);

    const result = await deleteDocument(accountId, document.id);

    setBusy(false);

    if (!result.ok) {
      setError(documentFailure(result));

      return;
    }

    setConfirming(false);
    setDeleted(true);
  };

  if (deleted) {
    return (
      <p className="form__status" role="status">
        {MESSAGES.documentDeleted}
      </p>
    );
  }

  return (
    <>
      <p className="form__status" role="status">
        {message}
      </p>
      <Panel
        description={documentSentence(document, moment)}
        title={document.name}
      >
        <form
          className="form"
          noValidate
          onSubmit={(event) => void save(event)}
        >
          <FormError message={confirming ? null : error} />
          <TextField
            help={MESSAGES.documentNameHelp}
            label={MESSAGES.documentNameLabel}
            maxLength={DOCUMENT_NAME_MAXIMUM_LENGTH}
            onChange={setName}
            value={name}
          />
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
          <div className="form__actions">
            <button
              className="button button--primary"
              disabled={busy}
              type="submit"
            >
              {MESSAGES.save}
            </button>
          </div>
        </form>
      </Panel>
      <Panel
        description={MESSAGES.documentDeleteDescription}
        title={MESSAGES.documentDelete}
      >
        <div className="form__actions">
          <button
            className="button button--danger"
            disabled={busy}
            onClick={() => {
              setError(null);
              setMessage(null);
              setConfirming(true);
            }}
            type="button"
          >
            {MESSAGES.documentDelete}
          </button>
        </div>
      </Panel>
      <ConfirmDialog
        busy={busy}
        confirmLabel={MESSAGES.documentDelete}
        description={MESSAGES.documentDeleteConfirm}
        error={confirming ? error : null}
        onCancel={() => {
          setError(null);
          setConfirming(false);
        }}
        onConfirm={() => void remove()}
        open={confirming}
        title={MESSAGES.documentDelete}
      />
    </>
  );
}

function Loaded({ documentId }: { documentId: string }): ReactNode {
  const { account } = useSession();

  const day = useDay();

  const { retry, setData, state } = useLoad(documentId, () =>
    loadEditing(account.id, documentId, account.access, day),
  );

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return <DocumentLoadFailure failure={state.failure} onRetry={retry} />;
  }

  if (account.access.documents !== AccessLevelEnum.EDITOR) {
    return <p className="notice">{MESSAGES.portfolioErrorForbidden}</p>;
  }

  return (
    <Form
      accountId={account.id}
      editing={state.data}
      onSaved={(document) => setData({ ...state.data, document })}
    />
  );
}

export function DocumentEdit(): ReactNode {
  const documentId = useRecordId();

  return (
    <>
      <PageHeader
        description={MESSAGES.documentChangeDescription}
        title={MESSAGES.documentChangeTitle}
      />
      {documentId ? (
        <Loaded key={documentId} documentId={documentId} />
      ) : (
        <p className="notice">{MESSAGES.portfolioMissingRecord}</p>
      )}
      <BackToDocuments />
    </>
  );
}
