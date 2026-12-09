import { DOCUMENT_MAXIMUM_BYTES } from '@rent-hub/contracts';
import { describe, expect, it } from 'vitest';

import {
  CONTRACT_RESOURCE,
  EXPENSE_RESOURCE,
  MAINTENANCE_RESOURCE,
  PROPERTY_RESOURCE,
  TENANT_RESOURCE,
} from '../application/activity.ts';
import {
  RECORD_AREAS,
  detectMediaType,
  downloadName,
  isAcceptedSize,
  isDocumentName,
  storageKey,
} from './documents.ts';

const PDF_START = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31];
const JPEG_START = [0xff, 0xd8, 0xff, 0xe0];
const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00];
const LONGEST_NAME = 200;

describe('document rules', () => {
  it('reads the type from the first bytes', () => {
    expect(detectMediaType(new Uint8Array(PDF_START))).toBe('application/pdf');
    expect(detectMediaType(new Uint8Array(JPEG_START))).toBe('image/jpeg');
    expect(detectMediaType(new Uint8Array(PNG_START))).toBe('image/png');
  });

  it('recognises nothing else', () => {
    const script = new TextEncoder().encode('<script>alert(1)</script>');

    expect(detectMediaType(script)).toBeNull();
    expect(detectMediaType(new Uint8Array(PDF_START.slice(0, 3)))).toBeNull();
    expect(detectMediaType(new Uint8Array(0))).toBeNull();
  });

  it('accepts sizes from one byte to the limit', () => {
    expect(isAcceptedSize(0)).toBe(false);
    expect(isAcceptedSize(1)).toBe(true);
    expect(isAcceptedSize(DOCUMENT_MAXIMUM_BYTES)).toBe(true);
    expect(isAcceptedSize(DOCUMENT_MAXIMUM_BYTES + 1)).toBe(false);
  });

  it('accepts plain names only', () => {
    expect(isDocumentName('Contrato 2026 (assinado).pdf')).toBe(true);
    expect(isDocumentName('a'.repeat(LONGEST_NAME))).toBe(true);
    expect(isDocumentName('a'.repeat(LONGEST_NAME + 1))).toBe(false);
    expect(isDocumentName('')).toBe(false);
    expect(isDocumentName(' recibo.pdf')).toBe(false);
    expect(isDocumentName('../recibo.pdf')).toBe(false);
    expect(isDocumentName('pasta\\recibo.pdf')).toBe(false);
    expect(isDocumentName('recibo\r\n.pdf')).toBe(false);
    expect(isDocumentName('recibo\u007f.pdf')).toBe(false);
  });

  it('ends a download name in the extension of the real type', () => {
    expect(downloadName('recibo.PDF', 'application/pdf')).toBe('recibo.PDF');
    expect(downloadName('foto.jpeg', 'image/jpeg')).toBe('foto.jpeg');
    expect(downloadName('foto', 'image/jpeg')).toBe('foto.jpg');
    expect(downloadName('fatura.exe', 'image/png')).toBe('fatura.exe.png');
  });

  it('names records the way the deleted items do', () => {
    expect(Object.keys(RECORD_AREAS).sort()).toEqual(
      [
        CONTRACT_RESOURCE,
        EXPENSE_RESOURCE,
        MAINTENANCE_RESOURCE,
        PROPERTY_RESOURCE,
        TENANT_RESOURCE,
      ].sort(),
    );
  });

  it('keeps each account under its own storage prefix', () => {
    expect(storageKey('account-1', 'document-1')).toBe(
      'accounts/account-1/documents/document-1',
    );
  });
});
