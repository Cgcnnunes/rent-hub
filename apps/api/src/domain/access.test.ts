import { describe, expect, it } from 'vitest';

import {
  AREAS,
  allows,
  allowsDocument,
  effectiveAccess,
  uniformAccess,
} from './access.ts';

describe('access rules', () => {
  it('lets a Viewer read, an Editor read and write, and No access do neither', () => {
    expect(allows('no_access', 'read')).toBe(false);
    expect(allows('no_access', 'write')).toBe(false);
    expect(allows('viewer', 'read')).toBe(true);
    expect(allows('viewer', 'write')).toBe(false);
    expect(allows('editor', 'read')).toBe(true);
    expect(allows('editor', 'write')).toBe(true);
  });

  it('gives the owner Editor everywhere and a member only what is recorded', () => {
    const owner = effectiveAccess(true, [
      { area: 'payments', level: 'no_access' },
    ]);
    const member = effectiveAccess(false, [
      { area: 'payments', level: 'editor' },
      { area: 'documents', level: 'viewer' },
      { area: 'unknown-area', level: 'editor' },
      { area: 'tenants', level: 'administrator' },
    ]);

    expect(Object.keys(owner).sort()).toEqual([...AREAS].sort());
    expect(new Set(Object.values(owner))).toEqual(new Set(['editor']));
    expect(member).toEqual({
      ...uniformAccess('no_access'),
      documents: 'viewer',
      payments: 'editor',
    });
  });

  it('requires access to both Documents and the associated record', () => {
    const access = {
      ...uniformAccess('no_access'),
      contracts: 'viewer',
      documents: 'viewer',
    } as const;

    expect(allowsDocument(access, 'contracts', 'read')).toBe(true);
    expect(allowsDocument(access, 'payments', 'read')).toBe(false);
    expect(allowsDocument(access, 'contracts', 'delete')).toBe(false);
    expect(allowsDocument(access, 'contracts', 'change')).toBe(false);

    const editor = { ...access, documents: 'editor' } as const;

    expect(allowsDocument(editor, 'contracts', 'delete')).toBe(true);
    expect(allowsDocument(editor, 'contracts', 'change')).toBe(true);
    expect(allowsDocument(editor, 'payments', 'delete')).toBe(false);
    expect(
      allowsDocument(
        { ...uniformAccess('editor'), documents: 'no_access' },
        'contracts',
        'read',
      ),
    ).toBe(false);
  });
});
