export type SqlValue = number | string | null;

export type SqlRow = Record<string, unknown>;

export interface SqlStatement {
  sql: string;
  values: SqlValue[];
}

export interface SqlDatabase {
  batch(statements: SqlStatement[]): Promise<number[]>;

  query(statement: SqlStatement): Promise<SqlRow[]>;
}

export function isSqlRow(value: unknown): value is SqlRow {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function textColumn(row: SqlRow, column: string): string {
  const value = row[column];

  if (typeof value !== 'string') {
    throw new Error(`Expected text in column ${column}`);
  }

  return value;
}

export function optionalTextColumn(row: SqlRow, column: string): string | null {
  return row[column] === null ? null : textColumn(row, column);
}

export function optionalNumberColumn(
  row: SqlRow,
  column: string,
): number | null {
  return row[column] === null ? null : numberColumn(row, column);
}

export function numberColumn(row: SqlRow, column: string): number {
  const value = row[column];

  if (typeof value !== 'number') {
    throw new Error(`Expected a number in column ${column}`);
  }

  return value;
}
