import {
  PROPERTY_RESOURCE,
  ROOM_RESOURCE,
  TENANT_RESOURCE,
} from '../../application/activity.ts';
import type {
  PortfolioRepository,
  PortfolioTable,
  PropertyRecord,
  PropertyTenantLink,
  RecordTimes,
  RoomRecord,
  TenantRecord,
} from '../../application/portfolio/ports.ts';
import { isPropertyType } from '../../domain/portfolio.ts';

import { ALWAYS, activityInsert } from './sql-activity.ts';
import type { SqlCondition } from './sql-activity.ts';
import {
  numberColumn,
  optionalNumberColumn,
  optionalTextColumn,
  textColumn,
} from './sql-database.ts';
import type {
  SqlDatabase,
  SqlRow,
  SqlStatement,
  SqlValue,
} from './sql-database.ts';
import { noAttachedDocuments } from './sql-document-repository.ts';
import { noActiveExpenses } from './sql-expense-repository.ts';
import { noActiveMaintenance } from './sql-maintenance-repository.ts';
import { softDeleteStatements } from './sql-lifecycle-repository.ts';
import type { SqlResourceLifecycle } from './sql-lifecycle-repository.ts';

const TABLES: Record<PortfolioTable, string> = {
  property: 'properties',
  room: 'rentable_rooms',
  tenant: 'tenants',
};

const ACTIVE_SQL = 'deleted_at IS NULL AND archived_at IS NULL';

const ARCHIVED_SQL = 'deleted_at IS NULL AND archived_at IS NOT NULL';

const PROPERTY_COLUMNS = `
  SELECT p.id, p.account_id, p.name, p.address, p.building_number, p.floor_door,
    p.postal_code, p.locality, p.property_type, p.bedrooms, p.area_square_meters,
    p.notes, p.created_at, p.updated_at, p.archived_at,
    (
      SELECT COUNT(*) FROM rentable_rooms r
      WHERE r.account_id = p.account_id AND r.property_id = p.id
        AND r.deleted_at IS NULL AND r.archived_at IS NULL
    ) AS room_count
  FROM properties p
`;

const SELECT_PROPERTY_SQL = `${PROPERTY_COLUMNS} WHERE p.account_id = ? AND p.id = ? AND p.deleted_at IS NULL`;

const PROPERTY_ORDER_SQL = 'ORDER BY p.name COLLATE NOCASE, p.id';

const INSERT_PROPERTY_SQL = `
  INSERT INTO properties
    (id, account_id, name, address, building_number, floor_door, postal_code, locality,
     property_type, bedrooms, area_square_meters, notes, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

const UPDATE_PROPERTY_SQL = `
  UPDATE properties
  SET name = ?, address = ?, building_number = ?, floor_door = ?, postal_code = ?, locality = ?,
    property_type = ?, bedrooms = ?, area_square_meters = ?, notes = ?, updated_at = ?
  WHERE account_id = ? AND id = ? AND ${ACTIVE_SQL}
`;

const ROOM_COLUMNS = `
  SELECT id, account_id, property_id, name, created_at, updated_at, archived_at
  FROM rentable_rooms
`;

const SELECT_ROOM_SQL = `${ROOM_COLUMNS} WHERE account_id = ? AND property_id = ? AND id = ? AND deleted_at IS NULL`;

const SELECT_ROOMS_SQL = `
  ${ROOM_COLUMNS} WHERE account_id = ? AND property_id = ? AND deleted_at IS NULL
  ORDER BY name COLLATE NOCASE, id
`;

const INSERT_ROOM_SQL = `
  INSERT INTO rentable_rooms (id, account_id, property_id, name, created_at, updated_at)
  SELECT ?, ?, ?, ?, ?, ?
  WHERE
`;

const UPDATE_ROOM_SQL = `
  UPDATE rentable_rooms SET name = ?, updated_at = ?
  WHERE account_id = ? AND id = ? AND ${ACTIVE_SQL}
`;

const TENANT_COLUMNS =
  't.id, t.account_id, t.name, t.email, t.phone, t.nif, t.created_at, t.updated_at, t.archived_at';

const SELECT_TENANT_SQL = `
  SELECT ${TENANT_COLUMNS} FROM tenants t
  WHERE t.account_id = ? AND t.id = ? AND t.deleted_at IS NULL
`;

const TENANT_ORDER_SQL = 'ORDER BY t.name COLLATE NOCASE, t.id';

const SELECT_PROPERTY_TENANTS_SQL = `
  SELECT ${TENANT_COLUMNS}
  FROM tenants t
  JOIN property_tenants l ON l.account_id = t.account_id AND l.tenant_id = t.id
  WHERE l.account_id = ? AND l.property_id = ? AND t.deleted_at IS NULL
  ${TENANT_ORDER_SQL}
`;

const INSERT_TENANT_SQL = `
  INSERT INTO tenants (id, account_id, name, email, phone, nif, created_at, updated_at)
  SELECT ?, ?, ?, ?, ?, ?, ?, ?
  WHERE
`;

const UPDATE_TENANT_SQL = `
  UPDATE tenants SET name = ?, email = ?, phone = ?, nif = ?, updated_at = ?
  WHERE account_id = ? AND id = ? AND ${ACTIVE_SQL}
`;

const LINK_MATCH_SQL = 'account_id = ? AND property_id = ? AND tenant_id = ?';

const SELECT_LINK_SQL = `SELECT 1 AS linked FROM property_tenants WHERE ${LINK_MATCH_SQL}`;

const INSERT_LINK_SQL = `
  INSERT INTO property_tenants (account_id, property_id, tenant_id, created_at)
  SELECT ?, ?, ?, ?
  WHERE
`;

const DELETE_LINK_SQL = `DELETE FROM property_tenants WHERE ${LINK_MATCH_SQL}`;

const LINKED_SQL = `EXISTS (SELECT 1 FROM property_tenants WHERE ${LINK_MATCH_SQL})`;

const AND_SEPARATOR = ' AND ';

function rowExists(
  table: PortfolioTable,
  accountId: string,
  id: string,
  stateSql: string,
): SqlCondition {
  return {
    sql: `EXISTS (SELECT 1 FROM ${TABLES[table]} WHERE account_id = ? AND id = ? AND ${stateSql})`,
    values: [accountId, id],
  };
}

function not(condition: SqlCondition): SqlCondition {
  return { sql: `NOT ${condition.sql}`, values: condition.values };
}

function all(conditions: SqlCondition[]): SqlCondition {
  return {
    sql: conditions.map((condition) => condition.sql).join(AND_SEPARATOR),
    values: conditions.flatMap((condition) => condition.values),
  };
}

function linkValues(link: PropertyTenantLink): SqlValue[] {
  return [link.accountId, link.propertyId, link.tenantId];
}

function linked(link: PropertyTenantLink): SqlCondition {
  return { sql: LINKED_SQL, values: linkValues(link) };
}

function conditional(
  sql: string,
  values: SqlValue[],
  condition: SqlCondition,
): SqlStatement {
  return {
    sql: `${sql} ${condition.sql}`,
    values: [...values, ...condition.values],
  };
}

function toTimes(row: SqlRow): RecordTimes {
  return {
    accountId: textColumn(row, 'account_id'),
    archivedAt: optionalTextColumn(row, 'archived_at'),
    createdAt: textColumn(row, 'created_at'),
    id: textColumn(row, 'id'),
    updatedAt: textColumn(row, 'updated_at'),
  };
}

function toProperty(row: SqlRow): PropertyRecord {
  const type = optionalTextColumn(row, 'property_type');

  return {
    ...toTimes(row),
    address: textColumn(row, 'address'),
    areaSquareMeters: optionalNumberColumn(row, 'area_square_meters'),
    bedrooms: optionalNumberColumn(row, 'bedrooms'),
    buildingNumber: optionalTextColumn(row, 'building_number'),
    floorDoor: optionalTextColumn(row, 'floor_door'),
    locality: textColumn(row, 'locality'),
    name: textColumn(row, 'name'),
    notes: optionalTextColumn(row, 'notes'),
    postalCode: textColumn(row, 'postal_code'),
    roomCount: numberColumn(row, 'room_count'),
    type: isPropertyType(type) ? type : null,
  };
}

function toRoom(row: SqlRow): RoomRecord {
  return {
    ...toTimes(row),
    name: textColumn(row, 'name'),
    propertyId: textColumn(row, 'property_id'),
  };
}

function toTenant(row: SqlRow): TenantRecord {
  return {
    ...toTimes(row),
    email: optionalTextColumn(row, 'email'),
    name: textColumn(row, 'name'),
    nif: optionalTextColumn(row, 'nif'),
    phone: optionalTextColumn(row, 'phone'),
  };
}

function propertyValues(record: PropertyRecord): SqlValue[] {
  return [
    record.name,
    record.address,
    record.buildingNumber,
    record.floorDoor,
    record.postalCode,
    record.locality,
    record.type,
    record.bedrooms,
    record.areaSquareMeters,
    record.notes,
  ];
}

function restoreStatement(
  table: PortfolioTable,
): SqlResourceLifecycle['restore'] {
  return (item, condition) => [
    {
      sql: `UPDATE ${TABLES[table]} SET deleted_at = NULL WHERE account_id = ? AND id = ? AND ${condition.sql}`,
      values: [item.accountId, item.resourceId, ...condition.values],
    },
  ];
}

function purgeStatement(
  tableName: string,
  column: string,
): (accountId: string, id: string, condition: SqlCondition) => SqlStatement {
  return (accountId, id, condition) => ({
    sql: `DELETE FROM ${tableName} WHERE account_id = ? AND ${column} = ? AND ${condition.sql}`,
    values: [accountId, id, ...condition.values],
  });
}

const PURGE_PROPERTY_LINKS = purgeStatement('property_tenants', 'property_id');

const PURGE_PROPERTY_ROOMS = purgeStatement('rentable_rooms', 'property_id');

const PURGE_PROPERTY = purgeStatement('properties', 'id');

const PURGE_ROOM = purgeStatement('rentable_rooms', 'id');

const PURGE_TENANT_LINKS = purgeStatement('property_tenants', 'tenant_id');

const PURGE_TENANT = purgeStatement('tenants', 'id');

export const PORTFOLIO_LIFECYCLES: SqlResourceLifecycle[] = [
  {
    purge: (item, condition) =>
      [PURGE_PROPERTY_LINKS, PURGE_PROPERTY_ROOMS, PURGE_PROPERTY].map(
        (statement) => statement(item.accountId, item.resourceId, condition),
      ),
    resourceType: PROPERTY_RESOURCE,
    restore: restoreStatement('property'),
  },
  {
    purge: (item, condition) => [
      PURGE_ROOM(item.accountId, item.resourceId, condition),
    ],
    resourceType: ROOM_RESOURCE,
    restore: restoreStatement('room'),
  },
  {
    purge: (item, condition) =>
      [PURGE_TENANT_LINKS, PURGE_TENANT].map((statement) =>
        statement(item.accountId, item.resourceId, condition),
      ),
    resourceType: TENANT_RESOURCE,
    restore: restoreStatement('tenant'),
  },
];

export function createSqlPortfolioRepository(
  database: SqlDatabase,
): PortfolioRepository {
  async function changedLast(statements: SqlStatement[]): Promise<boolean> {
    const changes = await database.batch(statements);

    return changes[changes.length - 1] === 1;
  }

  async function first<Result>(
    statement: SqlStatement,
    map: (row: SqlRow) => Result,
  ): Promise<Result | null> {
    const rows = await database.query(statement);

    return rows.length > 0 ? map(rows[0]) : null;
  }

  async function list<Result>(
    statement: SqlStatement,
    map: (row: SqlRow) => Result,
  ): Promise<Result[]> {
    const rows = await database.query(statement);

    return rows.map(map);
  }

  function stateSql(archived: boolean, alias: string): string {
    return `${alias}.deleted_at IS NULL AND ${alias}.archived_at IS ${archived ? 'NOT NULL' : 'NULL'}`;
  }

  return {
    findProperty(accountId, id) {
      return first(
        { sql: SELECT_PROPERTY_SQL, values: [accountId, id] },
        toProperty,
      );
    },

    findRoom(accountId, propertyId, id) {
      return first(
        { sql: SELECT_ROOM_SQL, values: [accountId, propertyId, id] },
        toRoom,
      );
    },

    findTenant(accountId, id) {
      return first(
        { sql: SELECT_TENANT_SQL, values: [accountId, id] },
        toTenant,
      );
    },

    async insertProperty(record, activity) {
      await database.batch([
        {
          sql: INSERT_PROPERTY_SQL,
          values: [
            record.id,
            record.accountId,
            ...propertyValues(record),
            record.createdAt,
            record.updatedAt,
          ],
        },
        activityInsert(activity),
      ]);
    },

    insertRoom(record, activity) {
      const condition = rowExists(
        'property',
        record.accountId,
        record.propertyId,
        ACTIVE_SQL,
      );

      return changedLast([
        activityInsert(activity, condition),
        conditional(
          INSERT_ROOM_SQL,
          [
            record.id,
            record.accountId,
            record.propertyId,
            record.name,
            record.createdAt,
            record.updatedAt,
          ],
          condition,
        ),
      ]);
    },

    async insertTenant(record, activities, link) {
      const condition = link
        ? rowExists('property', link.accountId, link.propertyId, ACTIVE_SQL)
        : ALWAYS;

      const changes = await database.batch([
        ...activities.map((activity) => activityInsert(activity, condition)),
        conditional(
          INSERT_TENANT_SQL,
          [
            record.id,
            record.accountId,
            record.name,
            record.email,
            record.phone,
            record.nif,
            record.createdAt,
            record.updatedAt,
          ],
          condition,
        ),
        ...(link
          ? [
              conditional(
                INSERT_LINK_SQL,
                [...linkValues(link), link.createdAt],
                condition,
              ),
            ]
          : []),
      ]);

      return changes[activities.length] === 1;
    },

    async isLinked(link) {
      const rows = await database.query({
        sql: SELECT_LINK_SQL,
        values: linkValues(link),
      });

      return rows.length > 0;
    },

    link(link, activity) {
      const condition = all([
        rowExists('property', link.accountId, link.propertyId, ACTIVE_SQL),
        rowExists('tenant', link.accountId, link.tenantId, ACTIVE_SQL),
        not(linked(link)),
      ]);

      return changedLast([
        activityInsert(activity, condition),
        conditional(
          INSERT_LINK_SQL,
          [...linkValues(link), link.createdAt],
          condition,
        ),
      ]);
    },

    listProperties(accountId, archived) {
      return list(
        {
          sql: `${PROPERTY_COLUMNS} WHERE p.account_id = ? AND ${stateSql(archived, 'p')} ${PROPERTY_ORDER_SQL}`,
          values: [accountId],
        },
        toProperty,
      );
    },

    listPropertyTenants(accountId, propertyId) {
      return list(
        { sql: SELECT_PROPERTY_TENANTS_SQL, values: [accountId, propertyId] },
        toTenant,
      );
    },

    listRooms(accountId, propertyId) {
      return list(
        { sql: SELECT_ROOMS_SQL, values: [accountId, propertyId] },
        toRoom,
      );
    },

    listTenants(accountId, archived) {
      return list(
        {
          sql: `SELECT ${TENANT_COLUMNS} FROM tenants t WHERE t.account_id = ? AND ${stateSql(archived, 't')} ${TENANT_ORDER_SQL}`,
          values: [accountId],
        },
        toTenant,
      );
    },

    setArchived(change, activity) {
      const from = change.archivedAt === null ? ARCHIVED_SQL : ACTIVE_SQL;

      return changedLast([
        activityInsert(
          activity,
          rowExists(change.table, change.accountId, change.id, from),
        ),
        {
          sql: `UPDATE ${TABLES[change.table]} SET archived_at = ?, updated_at = ? WHERE account_id = ? AND id = ? AND ${from}`,
          values: [
            change.archivedAt,
            change.updatedAt,
            change.accountId,
            change.id,
          ],
        },
      ]);
    },

    softDelete(table, deletion) {
      const { activity, item } = deletion;

      // Rooms hold no documents, and only properties have expenses and maintenance.
      const attached = [
        ...(table === 'room'
          ? []
          : [noAttachedDocuments(item.accountId, table, item.resourceId)]),
        ...(table === 'property'
          ? [
              noActiveExpenses(item.accountId, item.resourceId),
              noActiveMaintenance(item.accountId, item.resourceId),
            ]
          : []),
      ];

      return changedLast([
        ...softDeleteStatements(
          item,
          activity,
          all([
            rowExists(table, item.accountId, item.resourceId, ACTIVE_SQL),
            ...attached,
          ]),
        ),
        {
          sql: `UPDATE ${TABLES[table]} SET deleted_at = ? WHERE account_id = ? AND id = ? AND ${ACTIVE_SQL}${attached.map((condition) => ` AND ${condition.sql}`).join('')}`,
          values: [
            item.deletedAt,
            item.accountId,
            item.resourceId,
            ...attached.flatMap((condition) => condition.values),
          ],
        },
      ]);
    },

    unlink(link, activity) {
      return changedLast([
        activityInsert(activity, linked(link)),
        { sql: DELETE_LINK_SQL, values: linkValues(link) },
      ]);
    },

    updateProperty(record, activity) {
      return changedLast([
        activityInsert(
          activity,
          rowExists('property', record.accountId, record.id, ACTIVE_SQL),
        ),
        {
          sql: UPDATE_PROPERTY_SQL,
          values: [
            ...propertyValues(record),
            record.updatedAt,
            record.accountId,
            record.id,
          ],
        },
      ]);
    },

    updateRoom(record, activity) {
      return changedLast([
        activityInsert(
          activity,
          rowExists('room', record.accountId, record.id, ACTIVE_SQL),
        ),
        {
          sql: UPDATE_ROOM_SQL,
          values: [record.name, record.updatedAt, record.accountId, record.id],
        },
      ]);
    },

    updateTenant(record, activity) {
      return changedLast([
        activityInsert(
          activity,
          rowExists('tenant', record.accountId, record.id, ACTIVE_SQL),
        ),
        {
          sql: UPDATE_TENANT_SQL,
          values: [
            record.name,
            record.email,
            record.phone,
            record.nif,
            record.updatedAt,
            record.accountId,
            record.id,
          ],
        },
      ]);
    },
  };
}
