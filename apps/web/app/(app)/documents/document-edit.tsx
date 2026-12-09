'use client';

import { AreaEnum, DOCUMENT_NAME_MAXIMUM_LENGTH } from '@rent-hub/contracts';
import type { DocumentFile, DocumentRecordType } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import {
  DeletePanel,
  FormError,
  Panel,
  RadioChoice,
  SaveActions,
  deleteRecord,
  useEditState,
  useSession,
} from '../../_components';
import type { ApiResult } from '../../_lib';
import { deleteDocument, getDocument, updateDocument } from '../../_lib';
import { useDay } from '../contracts';
import { SelectField } from '../payments';
import { RecordPage, TextField } from '../properties';
import type { RecordContentProps } from '../properties';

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
  data: editing,
  setData,
}: RecordContentProps<Editing>): ReactNode {
  const { account } = useSession();

  const moment = useMoment();

  const { document, records } = editing;

  const [name, setName] = useState(document.name);

  const [recordType, setRecordType] = useState(document.recordType);

  const [recordId, setRecordId] = useState(document.recordId);

  const state = useEditState();

  const {
    busy,
    confirming,
    deleted,
    error,
    message,
    setBusy,
    setError,
    setMessage,
  } = state;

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

    setData({ ...editing, document: result.data });
    setMessage(MESSAGES.documentChanged);
  };

  const remove = (): Promise<void> =>
    deleteRecord(
      state,
      () => deleteDocument(accountId, document.id),
      documentFailure,
    );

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
          <SaveActions busy={busy} />
        </form>
      </Panel>
      <DeletePanel
        confirmDescription={MESSAGES.documentDeleteConfirm}
        description={MESSAGES.documentDeleteDescription}
        label={MESSAGES.documentDelete}
        onConfirm={() => void remove()}
        state={state}
      />
    </>
  );
}

export function DocumentEdit(): ReactNode {
  const day = useDay();

  return (
    <RecordPage
      back={<BackToDocuments />}
      content={Form}
      description={MESSAGES.documentChangeDescription}
      editorOf={AreaEnum.DOCUMENTS}
      failure={DocumentLoadFailure}
      load={(documentId, account) =>
        loadEditing(account.id, documentId, account.access, day)
      }
      title={MESSAGES.documentChangeTitle}
    />
  );
}
