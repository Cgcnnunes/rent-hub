import {
  DOCUMENT_LETTER_TYPES,
  DOCUMENT_MAXIMUM_BYTES,
  DOCUMENT_MEDIA_TYPES,
  DOCUMENT_NAME_MAXIMUM_LENGTH,
  DOCUMENT_RECORD_TYPES,
} from '@rent-hub/contracts';
import type {
  DocumentLetterType,
  DocumentMediaType,
  DocumentRecordType,
} from '@rent-hub/contracts';

import type { Area } from './access.ts';

// The first bytes of each accepted type, written in hexadecimal.
const PDF_SIGNATURE = '255044462d';

const JPEG_SIGNATURE = 'ffd8ff';

const PNG_SIGNATURE = '89504e470d0a1a0a';

export const HEXADECIMAL = 16;

const HEXADECIMAL_DIGITS_PER_BYTE = 2;

const SIGNATURES: [DocumentMediaType, string][] = [
  ['application/pdf', PDF_SIGNATURE],
  ['image/jpeg', JPEG_SIGNATURE],
  ['image/png', PNG_SIGNATURE],
];

const EXTENSIONS: Record<DocumentMediaType, string[]> = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
};

const FIRST_PRINTABLE_CODE = 0x20;

const DELETE_CODE = 0x7f;

const PATH_SEPARATORS = ['/', '\\'];

function toHexadecimal(bytes: Uint8Array): string {
  return [...bytes]
    .map((byte) => byte.toString(HEXADECIMAL).padStart(HEXADECIMAL_DIGITS_PER_BYTE, '0'))
    .join('');
}

export const RECORD_AREAS: Record<DocumentRecordType, Area> = {
  contract: 'contracts',
  expense: 'expenses',
  maintenance: 'maintenance',
  property: 'properties',
  tenant: 'tenants',
};

export function isDocumentRecordType(value: unknown): value is DocumentRecordType {
  return DOCUMENT_RECORD_TYPES.some((type) => type === value);
}

export function isDocumentLetterType(value: unknown): value is DocumentLetterType {
  return DOCUMENT_LETTER_TYPES.some((type) => type === value);
}

export function isDocumentMediaType(value: unknown): value is DocumentMediaType {
  return DOCUMENT_MEDIA_TYPES.some((type) => type === value);
}

/** Reads the type from the first bytes of the file, never from its name. */
export function detectMediaType(content: Uint8Array): DocumentMediaType | null {
  const found = SIGNATURES.find(([, signature]) => {
    const length = signature.length / HEXADECIMAL_DIGITS_PER_BYTE;

    return content.byteLength >= length && toHexadecimal(content.subarray(0, length)) === signature;
  });

  return found ? found[0] : null;
}

export function isAcceptedSize(bytes: number): boolean {
  return bytes > 0 && bytes <= DOCUMENT_MAXIMUM_BYTES;
}

/** A name is plain text: no control characters and no folder separators. */
export function isDocumentName(value: string): boolean {
  if (value.length === 0 || value.length > DOCUMENT_NAME_MAXIMUM_LENGTH) {
    return false;
  }

  if (value !== value.trim()) return false;

  return [...value].every((character) => {
    const code = character.charCodeAt(0);

    return (
      code >= FIRST_PRINTABLE_CODE && code !== DELETE_CODE && !PATH_SEPARATORS.includes(character)
    );
  });
}

/** The name a download is saved under: it always ends in the real type's extension. */
export function downloadName(name: string, mediaType: DocumentMediaType): string {
  const extensions = EXTENSIONS[mediaType];

  const lowered = name.toLowerCase();

  return extensions.some((extension) => lowered.endsWith(extension))
    ? name
    : `${name}${extensions[0]}`;
}

export function storageKey(accountId: string, documentId: string): string {
  return `accounts/${accountId}/documents/${documentId}`;
}
