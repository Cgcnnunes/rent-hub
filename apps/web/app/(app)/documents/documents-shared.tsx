'use client';

import { Panel, RetryNotice } from '../../_components';
import {
  AccessLevelEnum,
  DOCUMENT_MAXIMUM_BYTES,
  DOCUMENT_NAME_MAXIMUM_LENGTH,
  DocumentRecordTypeEnum,
  ErrorCodeEnum,
  RequestFieldEnum,
} from '@rent-hub/contracts';
import type {
  AreaAccess,
  DocumentFile,
  DocumentMediaType,
  DocumentRecordType,
} from '@rent-hub/contracts';
import { LOCALE, MESSAGES, formatDate } from '@rent-hub/localization';
import Link from 'next/link';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { useSession } from '../../_components';
import type { ApiFailure, ApiResult, LetterReference, RecordReference } from '../../_lib';
import { areaFailureMessage } from '../../_lib';
import {
  PageParameterEnum,
  PagePathEnum,
  SeparatorEnum,
  listContracts,
  listExpenses,
  listMaintenance,
  listProperties,
  listTenants,
} from '../../_lib';
import { signerNames, spaceName } from '../contracts';
import { expenseTitle } from '../expenses';

const PATH_SEPARATORS = ['/', '\\'];

const BYTES_PER_KILOBYTE = 1000;

const BYTES_PER_MEGABYTE = 1_000_000;

const KILOBYTE_UNIT = 'kB';

const MEGABYTE_UNIT = 'MB';

const SIZE_DECIMALS = 1;

const EXTENSIONS: Record<DocumentMediaType, string[]> = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
};

const TYPE_LABELS: Record<DocumentMediaType, string> = {
  'application/pdf': MESSAGES.documentTypePdf,
  'image/jpeg': MESSAGES.documentTypeImage,
  'image/png': MESSAGES.documentTypeImage,
};

// The records a document can be given to.
export const RECORD_TYPES: readonly DocumentRecordType[] = [
  'property',
  'tenant',
  'contract',
  'expense',
  'maintenance',
];

export const KIND_LABELS: Record<DocumentRecordType, string> = {
  contract: MESSAGES.documentKindContract,
  expense: MESSAGES.documentKindExpense,
  maintenance: MESSAGES.documentKindMaintenance,
  property: MESSAGES.documentKindProperty,
  tenant: MESSAGES.documentKindTenant,
};

export const BELONGS_LABELS: Record<DocumentRecordType, string> = {
  contract: MESSAGES.documentBelongsContract,
  expense: MESSAGES.documentBelongsExpense,
  maintenance: MESSAGES.documentBelongsMaintenance,
  property: MESSAGES.documentBelongsProperty,
  tenant: MESSAGES.documentBelongsTenant,
};

export const RECORD_QUESTIONS: Record<DocumentRecordType, string> = {
  contract: MESSAGES.documentRecordContract,
  expense: MESSAGES.documentRecordExpense,
  maintenance: MESSAGES.documentRecordMaintenance,
  property: MESSAGES.documentRecordProperty,
  tenant: MESSAGES.documentRecordTenant,
};

const RECORD_AREAS: Record<DocumentRecordType, keyof AreaAccess> = {
  contract: 'contracts',
  expense: 'expenses',
  maintenance: 'maintenance',
  property: 'properties',
  tenant: 'tenants',
};

const FAILURE_MESSAGES: Record<string, string> = {
  [ErrorCodeEnum.FILE_REJECTED]: MESSAGES.documentErrorRejected,
  [ErrorCodeEnum.FILE_TOO_LARGE]: MESSAGES.documentErrorTooLarge,
  [ErrorCodeEnum.FORBIDDEN]: MESSAGES.portfolioErrorForbidden,
  [ErrorCodeEnum.NOT_FOUND]: MESSAGES.documentErrorMissing,
  [ErrorCodeEnum.SCAN_UNAVAILABLE]: MESSAGES.documentErrorScan,
  [ErrorCodeEnum.STORAGE_FULL]: MESSAGES.documentErrorStorageFull,
  [ErrorCodeEnum.UNSUPPORTED_MEDIA_TYPE]: MESSAGES.documentErrorType,
  [ErrorCodeEnum.UPLOADS_UNAVAILABLE]: MESSAGES.documentErrorUnavailable,
};

const FIELD_MESSAGES: Record<string, string> = {
  [RequestFieldEnum.FILE]: MESSAGES.documentErrorContent,
  [RequestFieldEnum.LETTER_TYPE]: MESSAGES.letterErrorMissing,
  [RequestFieldEnum.NAME]: MESSAGES.documentNameInvalid,
  [RequestFieldEnum.RECORD_ID]: MESSAGES.documentErrorRecord,
};

export function documentFailure(failure: ApiFailure): string {
  return areaFailureMessage(failure, FAILURE_MESSAGES, FIELD_MESSAGES);
}

export function editDocumentPath(documentId: string): string {
  return `${PagePathEnum.EDIT_DOCUMENT}?${PageParameterEnum.ID}=${documentId}`;
}

export function newDocumentPath(record: RecordReference): string {
  return `${PagePathEnum.NEW_DOCUMENT}?${PageParameterEnum.RECORD_TYPE}=${record.recordType}&${PageParameterEnum.RECORD_ID}=${record.recordId}`;
}

export function newLetterPath(contractId: string, letter: LetterReference): string {
  const path = `${newDocumentPath({ recordId: contractId, recordType: DocumentRecordTypeEnum.CONTRACT })}&${PageParameterEnum.LETTER_TYPE}=${letter.letterType}`;

  return letter.rentChangeId === null
    ? path
    : `${path}&${PageParameterEnum.RENT_CHANGE_ID}=${letter.rentChangeId}`;
}

export function isDocumentName(value: string): boolean {
  const name = value.trim();

  return (
    name.length > 0 &&
    name.length <= DOCUMENT_NAME_MAXIMUM_LENGTH &&
    !PATH_SEPARATORS.some((separator) => name.includes(separator))
  );
}

export function isAcceptedSize(bytes: number): boolean {
  return bytes > 0 && bytes <= DOCUMENT_MAXIMUM_BYTES;
}

// The name a download is saved under always ends in the extension of the real type.
export function downloadName(document: DocumentFile): string {
  const extensions = EXTENSIONS[document.mediaType];

  const lowered = document.name.toLowerCase();

  return extensions.some((extension) => lowered.endsWith(extension))
    ? document.name
    : `${document.name}${extensions[0]}`;
}

export function formatSize(bytes: number): string {
  const inMegabytes = bytes >= BYTES_PER_MEGABYTE;

  const amount = new Intl.NumberFormat(LOCALE, {
    maximumFractionDigits: inMegabytes ? SIZE_DECIMALS : 0,
  }).format(bytes / (inMegabytes ? BYTES_PER_MEGABYTE : BYTES_PER_KILOBYTE));

  return `${amount} ${inMegabytes ? MEGABYTE_UNIT : KILOBYTE_UNIT}`;
}

// Returns a formatter of moments (ISO timestamps) as days in the person's format and time zone.
export function useMoment(): (moment: string) => string {
  const { preferences } = useSession();

  return (moment) =>
    formatDate(new Date(moment), {
      dateFormat: preferences.dateFormat,
      timeZone: preferences.timeZone,
    });
}

// Says in one sentence what a document is and when it was saved.
export function documentSentence(
  document: DocumentFile,
  moment: (value: string) => string,
): string {
  return `${TYPE_LABELS[document.mediaType]}, ${formatSize(document.sizeBytes)}. ${MESSAGES.documentSavedOn} ${moment(document.createdAt)}.`;
}

// Hands a downloaded file to the browser, which saves it like any other download.
export function saveFile(content: Blob, name: string): void {
  const address = URL.createObjectURL(content);

  const link = document.createElement('a');

  link.href = address;
  link.download = name;
  link.click();

  URL.revokeObjectURL(address);
}

export interface RecordOption {
  id: string;
  label: string;
}

export type Records = Record<DocumentRecordType, RecordOption[]>;

export function canSee(access: AreaAccess, recordType: DocumentRecordType): boolean {
  return access[RECORD_AREAS[recordType]] !== AccessLevelEnum.NO_ACCESS;
}

async function options<Item>(
  visible: boolean,
  load: () => Promise<ApiResult<Item[]>>,
  toOption: (item: Item) => RecordOption,
): Promise<ApiResult<RecordOption[]>> {
  if (!visible) return { data: [], ok: true };

  const result = await load();

  return result.ok ? { data: result.data.map(toOption), ok: true } : result;
}

/**
 * Loads the records a document can belong to, leaving out the areas the member
 * cannot see. An expense is named by its type, amount, and date, so it needs
 * the formatter of calendar days.
 */
export async function loadRecords(
  accountId: string,
  access: AreaAccess,
  day: (date: string) => string,
): Promise<ApiResult<Records>> {
  const [maintenance, property, tenant, contract, expense] = await Promise.all([
    options(
      canSee(access, 'maintenance'),
      () => listMaintenance(accountId),
      (item) => ({
        id: item.id,
        label: `${item.title}${SeparatorEnum.LABEL}${day(item.reportedDate)}`,
      }),
    ),
    options(
      canSee(access, 'property'),
      () => listProperties(accountId, false),
      (item) => ({ id: item.id, label: item.name }),
    ),
    options(
      canSee(access, 'tenant'),
      () => listTenants(accountId),
      (item) => ({ id: item.id, label: item.name }),
    ),
    options(
      canSee(access, 'contract'),
      () => listContracts(accountId),
      (item) => ({
        id: item.id,
        label: `${spaceName(item)}${SeparatorEnum.LABEL}${signerNames(item)}`,
      }),
    ),
    options(
      canSee(access, 'expense'),
      async () => {
        const result = await listExpenses(accountId);

        return result.ok ? { data: result.data.expenses, ok: true } : result;
      },
      (item) => ({
        id: item.id,
        label: `${expenseTitle(item)}${SeparatorEnum.LABEL}${day(item.expenseDate)}`,
      }),
    ),
  ]);

  if (!property.ok) return property;

  if (!tenant.ok) return tenant;

  if (!contract.ok) return contract;

  if (!expense.ok) return expense;

  if (!maintenance.ok) return maintenance;

  return {
    data: {
      contract: contract.data,
      expense: expense.data,
      maintenance: maintenance.data,
      property: property.data,
      tenant: tenant.data,
    },
    ok: true,
  };
}

export function recordLabel(records: Records, record: RecordReference): string {
  return (
    records[record.recordType].find((option) => option.id === record.recordId)?.label ??
    MESSAGES.documentRecordOther
  );
}

export interface Saving {
  busy: boolean;
  error: string | null;
  saved: boolean;
  send: (upload: Promise<ApiResult<DocumentFile>>) => Promise<void>;
  setError: (message: string | null) => void;
}

/** Follows one upload: whether it is under way, why it failed, and whether it was saved. */
export function useSaving(): Saving {
  const [busy, setBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const [saved, setSaved] = useState(false);

  const send = async (upload: Promise<ApiResult<DocumentFile>>): Promise<void> => {
    setBusy(true);
    setError(null);

    const result = await upload;

    setBusy(false);

    if (result.ok) setSaved(true);
    else setError(documentFailure(result));
  };

  return { busy, error, saved, send, setError };
}

// Shown while a file is sent and checked, which takes longest after the checker has been idle.
export function SavingDocument({ fileName }: { fileName: string }): ReactNode {
  return (
    <Panel title={MESSAGES.documentSaving}>
      <p>
        {MESSAGES.documentChosenFile} <strong>{fileName}</strong>
      </p>
      <p className="notice" role="status">
        <strong>{MESSAGES.documentSavingCheck}</strong> {MESSAGES.documentSavingWait}
      </p>
    </Panel>
  );
}

export function BackToDocuments(): ReactNode {
  return (
    <p>
      <Link className="link" href={PagePathEnum.DOCUMENTS}>
        {MESSAGES.documentBackToList}
      </Link>
    </p>
  );
}

export function DocumentLoadFailure({
  failure,
  onRetry,
}: {
  failure: ApiFailure;
  onRetry: () => void;
}): ReactNode {
  return <RetryNotice message={documentFailure(failure)} onRetry={onRetry} />;
}
