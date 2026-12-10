/** Pieces of SQL text that the repositories assemble into statements. */
export const SqlFragmentEnum = {
  AND_SEPARATOR: ' AND ',
  LIST_SEPARATOR: ', ',
  PLACEHOLDER: '?',
  PROPERTY_FILTER: 'property_id = ?',
  RECORD_MATCH: 'account_id = ? AND id = ?',
  TENANT_ORDER: 'ORDER BY t.name COLLATE NOCASE, t.id',
} as const;

export type SqlFragment =
  (typeof SqlFragmentEnum)[keyof typeof SqlFragmentEnum];

/** SQLite stores booleans as integers; this is the value of true. */
export const SQL_TRUE = 1;

/** SQLite stores booleans as integers; this is the value of false. */
export const SQL_FALSE = 0;

export function sqlBoolean(value: boolean): number {
  return value ? SQL_TRUE : SQL_FALSE;
}
