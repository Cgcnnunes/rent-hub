'use client';

import {
  DOCUMENT_MAXIMUM_BYTES,
  DOCUMENT_NAME_MAXIMUM_LENGTH,
} from '@rent-hub/contracts';
import type {
  AreaAccess,
  DocumentFile,
  DocumentMediaType,
  DocumentRecordType,
} from '@rent-hub/contracts';
import { LOCALE, MESSAGES, formatDate } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { useSession } from '../../_components/session';
import type { ApiFailure, ApiResult } from '../../_lib/api';
import { listContracts } from '../../_lib/contracts-api';
import {
  FILE_FIELD,
  FILE_REJECTED_CODE,
  FILE_TOO_LARGE_CODE,
  NAME_FIELD,
  RECORD_ID_FIELD,
  SCAN_UNAVAILABLE_CODE,
  UNSUPPORTED_MEDIA_TYPE_CODE,
  UPLOADS_UNAVAILABLE_CODE,
} from '../../_lib/documents-api';
import type { RecordReference } from '../../_lib/documents-api';
import { listExpenses } from '../../_lib/expenses-api';
import { listMaintenance } from '../../_lib/maintenance-api';
import { failureMessage } from '../../_lib/messages';
import {
  FORBIDDEN_CODE,
  NOT_FOUND_CODE,
  VALIDATION_FAILED_CODE,
  listProperties,
  listTenants,
} from '../../_lib/portfolio-api';
import { signerNames, spaceName } from '../contracts/contracts-shared';
import { expenseTitle } from '../expenses/expenses-shared';
import { NO_ACCESS_LEVEL } from '../properties/portfolio-shared';

export const DOCUMENTS_PATH = '/documents';

export const NEW_DOCUMENT_PATH = '/documents/new';

const EDIT_DOCUMENT_PATH = '/documents/edit';

const RECORD_PARAMETER = 'id';

export const RECORD_TYPE_PARAMETER = 'recordType';

export const RECORD_ID_PARAMETER = 'recordId';

const NAME_SEPARATOR = ' · ';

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
  [FILE_REJECTED_CODE]: MESSAGES.documentErrorRejected,
  [FILE_TOO_LARGE_CODE]: MESSAGES.documentErrorTooLarge,
  [FORBIDDEN_CODE]: MESSAGES.portfolioErrorForbidden,
  [NOT_FOUND_CODE]: MESSAGES.documentErrorMissing,
  [SCAN_UNAVAILABLE_CODE]: MESSAGES.documentErrorScan,
  [UNSUPPORTED_MEDIA_TYPE_CODE]: MESSAGES.documentErrorType,
  [UPLOADS_UNAVAILABLE_CODE]: MESSAGES.documentErrorUnavailable,
};

const FIELD_MESSAGES: Record<string, string> = {
  [FILE_FIELD]: MESSAGES.documentErrorContent,
  [NAME_FIELD]: MESSAGES.documentNameInvalid,
  [RECORD_ID_FIELD]: MESSAGES.documentErrorRecord,
};

export function documentFailure(failure: ApiFailure): string {
  if (failure.code === VALIDATION_FAILED_CODE) {
    const field = failure.fields.find((name) => name in FIELD_MESSAGES);

    return field ? FIELD_MESSAGES[field] : MESSAGES.portfolioFieldsInvalid;
  }

  return FAILURE_MESSAGES[failure.code] ?? failureMessage(failure);
}

export function editDocumentPath(documentId: string): string {
  return `${EDIT_DOCUMENT_PATH}?${RECORD_PARAMETER}=${documentId}`;
}

export function newDocumentPath(record: RecordReference): string {
  return `${NEW_DOCUMENT_PATH}?${RECORD_TYPE_PARAMETER}=${record.recordType}&${RECORD_ID_PARAMETER}=${record.recordId}`;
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

export function canSee(
  access: AreaAccess,
  recordType: DocumentRecordType,
): boolean {
  return access[RECORD_AREAS[recordType]] !== NO_ACCESS_LEVEL;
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
        label: `${item.title}${NAME_SEPARATOR}${day(item.reportedDate)}`,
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
        label: `${spaceName(item)}${NAME_SEPARATOR}${signerNames(item)}`,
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
        label: `${expenseTitle(item)}${NAME_SEPARATOR}${day(item.expenseDate)}`,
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
    records[record.recordType].find((option) => option.id === record.recordId)
      ?.label ?? MESSAGES.documentRecordOther
  );
}

export function BackToDocuments(): ReactNode {
  return (
    <p>
      <Link className="link" href={DOCUMENTS_PATH}>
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
  return (
    <>
      <p className="notice notice--danger" role="alert">
        {documentFailure(failure)}
      </p>
      <div className="form__actions">
        <button className="button" onClick={onRetry} type="button">
          {MESSAGES.retry}
        </button>
      </div>
    </>
  );
}
