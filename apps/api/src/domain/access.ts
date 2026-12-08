export const AREAS = [
  'properties',
  'tenants',
  'contracts',
  'payments',
  'expenses',
  'maintenance',
  'documents',
  'notifications',
  'activity',
] as const;

export type Area = (typeof AREAS)[number];

export const NO_ACCESS = 'no_access';

export const VIEWER = 'viewer';

export const EDITOR = 'editor';

export const ACCESS_LEVELS = [NO_ACCESS, VIEWER, EDITOR] as const;

export type AccessLevel = (typeof ACCESS_LEVELS)[number];

export type AreaAccess = Record<Area, AccessLevel>;

export type Operation = 'read' | 'write';

export type DocumentOperation = 'change' | 'delete' | 'read';

const DOCUMENTS_AREA: Area = 'documents';

export function isArea(value: string): value is Area {
  return AREAS.some((area) => area === value);
}

export function isAccessLevel(value: unknown): value is AccessLevel {
  return ACCESS_LEVELS.some((level) => level === value);
}

export function uniformAccess(level: AccessLevel): AreaAccess {
  return {
    activity: level,
    contracts: level,
    documents: level,
    expenses: level,
    maintenance: level,
    notifications: level,
    payments: level,
    properties: level,
    tenants: level,
  };
}

export function effectiveAccess(
  isOwner: boolean,
  entries: { area: string; level: string }[],
): AreaAccess {
  if (isOwner) return uniformAccess(EDITOR);

  const access = uniformAccess(NO_ACCESS);

  for (const entry of entries) {
    if (isArea(entry.area) && isAccessLevel(entry.level)) {
      access[entry.area] = entry.level;
    }
  }

  return access;
}

export function allows(level: AccessLevel, operation: Operation): boolean {
  return operation === 'read' ? level !== NO_ACCESS : level === EDITOR;
}

export function allowsRecord(
  access: AreaAccess,
  area: string,
  associatedArea: string | null,
  operation: Operation,
): boolean {
  if (!isArea(area) || !allows(access[area], operation)) return false;

  if (associatedArea === null) return true;

  return isArea(associatedArea) && allows(access[associatedArea], 'read');
}

export function allowsDocument(
  access: AreaAccess,
  associatedArea: Area,
  operation: DocumentOperation,
): boolean {
  const documents = access[DOCUMENTS_AREA];

  const canSeeRecord = allows(access[associatedArea], 'read');

  return operation === 'read'
    ? allows(documents, 'read') && canSeeRecord
    : allows(documents, 'write') && canSeeRecord;
}
