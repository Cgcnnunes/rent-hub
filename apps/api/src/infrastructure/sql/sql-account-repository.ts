import type {
  AccessEntry,
  AccountRepository,
  InvitationRecord,
  MemberRecord,
} from '../../application/accounts/index.ts';

import { activityInsert } from './sql-activity.ts';
import { optionalTextColumn, textColumn } from './sql-database.ts';
import type { SqlDatabase, SqlRow, SqlStatement } from './sql-database.ts';

const SELECT_MEMBERSHIP_SQL = `
  SELECT a.owner_user_id, a.name
  FROM accounts a JOIN account_memberships m ON m.account_id = a.id
  WHERE a.id = ? AND m.user_id = ?
`;

const SELECT_ACCOUNTS_SQL = `
  SELECT a.id, a.owner_user_id, a.name
  FROM account_memberships m JOIN accounts a ON a.id = m.account_id
  WHERE m.user_id = ?
  ORDER BY (a.owner_user_id = m.user_id) DESC, m.created_at, a.id
`;

const SELECT_USER_ACCESS_SQL =
  'SELECT account_id, area, access_level FROM membership_area_access WHERE user_id = ?';

const MEMBER_COLUMNS = `
  SELECT m.user_id, m.created_at, c.email
  FROM account_memberships m
  JOIN accounts a ON a.id = m.account_id
  LEFT JOIN user_credentials c ON c.user_id = m.user_id
  WHERE m.account_id = ?
`;

const SELECT_MEMBERS_SQL = `${MEMBER_COLUMNS} ORDER BY (m.user_id = a.owner_user_id) DESC, m.created_at, m.user_id`;

const SELECT_MEMBER_SQL = `${MEMBER_COLUMNS} AND m.user_id = ?`;

const SELECT_ACCOUNT_ACCESS_SQL =
  'SELECT user_id, area, access_level FROM membership_area_access WHERE account_id = ?';

const SELECT_MEMBER_EMAIL_SQL = `
  SELECT m.user_id
  FROM account_memberships m JOIN user_credentials c ON c.user_id = m.user_id
  WHERE m.account_id = ? AND c.email = ?
`;

const INVITATION_COLUMNS =
  'SELECT id, account_id, email, created_at, expires_at FROM invitations';

const SELECT_INVITATIONS_SQL = `${INVITATION_COLUMNS} WHERE account_id = ? ORDER BY created_at, id`;

const SELECT_INVITATION_SQL = `${INVITATION_COLUMNS} WHERE account_id = ? AND id = ?`;

const SELECT_INVITATION_BY_EMAIL_SQL = `${INVITATION_COLUMNS} WHERE account_id = ? AND email = ?`;

const SELECT_INVITATION_BY_TOKEN_SQL = `${INVITATION_COLUMNS} WHERE token_hash = ?`;

const SELECT_INVITATION_ACCESS_SQL = `
  SELECT a.invitation_id, a.area, a.access_level
  FROM invitation_area_access a JOIN invitations i ON i.id = a.invitation_id
  WHERE i.account_id = ?
`;

const DELETE_INVITATION_ACCESS_SQL = `
  DELETE FROM invitation_area_access
  WHERE invitation_id IN (SELECT id FROM invitations WHERE account_id = ? AND id = ?)
`;

const DELETE_INVITATION_SQL =
  'DELETE FROM invitations WHERE account_id = ? AND id = ?';

const INSERT_INVITATION_SQL = `
  INSERT INTO invitations
    (id, account_id, email, token_hash, invited_by_user_id, created_at, expires_at)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`;

const INSERT_INVITATION_ACCESS_SQL =
  'INSERT INTO invitation_area_access (invitation_id, area, access_level) VALUES (?, ?, ?)';

const RENEW_INVITATION_SQL =
  'UPDATE invitations SET token_hash = ?, expires_at = ? WHERE id = ?';

const VALID_INVITATION_SQL = 'token_hash = ? AND expires_at > ? AND email = ?';

const ACCEPT_MEMBERSHIP_SQL = `
  INSERT OR IGNORE INTO account_memberships (account_id, user_id, created_at)
  SELECT account_id, ?, ? FROM invitations WHERE ${VALID_INVITATION_SQL}
`;

const ACCEPT_ACCESS_SQL = `
  INSERT OR REPLACE INTO membership_area_access (account_id, user_id, area, access_level)
  SELECT i.account_id, ?, a.area, a.access_level
  FROM invitation_area_access a JOIN invitations i ON i.id = a.invitation_id
  WHERE i.token_hash = ? AND i.expires_at > ? AND i.email = ?
`;

const ACCEPT_DELETE_ACCESS_SQL = `
  DELETE FROM invitation_area_access
  WHERE invitation_id IN (SELECT id FROM invitations WHERE ${VALID_INVITATION_SQL})
`;

const ACCEPT_DELETE_INVITATION_SQL = `DELETE FROM invitations WHERE ${VALID_INVITATION_SQL}`;

const UPSERT_MEMBER_ACCESS_SQL = `
  INSERT INTO membership_area_access (account_id, user_id, area, access_level)
  VALUES (?, ?, ?, ?)
  ON CONFLICT (account_id, user_id, area) DO UPDATE SET access_level = excluded.access_level
`;

const UPDATE_ACCOUNT_NAME_SQL = 'UPDATE accounts SET name = ? WHERE id = ?';

const DELETE_MEMBER_ACCESS_SQL =
  'DELETE FROM membership_area_access WHERE account_id = ? AND user_id = ?';

// What a member has read goes with the membership.
const DELETE_MEMBER_READS_SQL =
  'DELETE FROM notification_reads WHERE account_id = ? AND user_id = ?';

const DELETE_MEMBERSHIP_SQL =
  'DELETE FROM account_memberships WHERE account_id = ? AND user_id = ?';

const VALID_INVITATION_EXISTS_SQL = `EXISTS (SELECT 1 FROM invitations WHERE ${VALID_INVITATION_SQL})`;

const INVITATION_EXISTS_SQL =
  'EXISTS (SELECT 1 FROM invitations WHERE account_id = ? AND id = ?)';

const MEMBERSHIP_EXISTS_SQL =
  'EXISTS (SELECT 1 FROM account_memberships WHERE account_id = ? AND user_id = ?)';

function groupEntries(
  rows: SqlRow[],
  keyColumn: string,
): Map<string, AccessEntry[]> {
  const groups = new Map<string, AccessEntry[]>();

  for (const row of rows) {
    const key = textColumn(row, keyColumn);

    const entries = groups.get(key) ?? [];

    entries.push({
      area: textColumn(row, 'area'),
      level: textColumn(row, 'access_level'),
    });

    groups.set(key, entries);
  }

  return groups;
}

export function createSqlAccountRepository(
  database: SqlDatabase,
): AccountRepository {
  async function members(
    accountId: string,
    statement: SqlStatement,
  ): Promise<MemberRecord[]> {
    const rows = await database.query(statement);

    const access = groupEntries(
      await database.query({
        sql: SELECT_ACCOUNT_ACCESS_SQL,
        values: [accountId],
      }),
      'user_id',
    );

    return rows.map((row) => {
      const userId = textColumn(row, 'user_id');

      return {
        email: optionalTextColumn(row, 'email'),
        entries: access.get(userId) ?? [],
        joinedAt: textColumn(row, 'created_at'),
        userId,
      };
    });
  }

  async function invitations(
    statement: SqlStatement,
  ): Promise<InvitationRecord[]> {
    const rows = await database.query(statement);

    if (rows.length === 0) return [];

    const access = groupEntries(
      await database.query({
        sql: SELECT_INVITATION_ACCESS_SQL,
        values: [textColumn(rows[0], 'account_id')],
      }),
      'invitation_id',
    );

    return rows.map((row) => {
      const id = textColumn(row, 'id');

      return {
        accountId: textColumn(row, 'account_id'),
        createdAt: textColumn(row, 'created_at'),
        email: textColumn(row, 'email'),
        entries: access.get(id) ?? [],
        expiresAt: textColumn(row, 'expires_at'),
        id,
      };
    });
  }

  async function oneInvitation(
    statement: SqlStatement,
  ): Promise<InvitationRecord | null> {
    const [invitation] = await invitations(statement);

    return invitation ?? null;
  }

  function deleteInvitationStatements(
    accountId: string,
    id: string,
  ): SqlStatement[] {
    return [
      { sql: DELETE_INVITATION_ACCESS_SQL, values: [accountId, id] },
      { sql: DELETE_INVITATION_SQL, values: [accountId, id] },
    ];
  }

  return {
    async acceptInvitation(tokenHash, userId, email, now, activity) {
      const valid = [tokenHash, now, email];

      const changes = await database.batch([
        activityInsert(activity, {
          sql: VALID_INVITATION_EXISTS_SQL,
          values: valid,
        }),
        { sql: ACCEPT_MEMBERSHIP_SQL, values: [userId, now, ...valid] },
        { sql: ACCEPT_ACCESS_SQL, values: [userId, ...valid] },
        { sql: ACCEPT_DELETE_ACCESS_SQL, values: valid },
        { sql: ACCEPT_DELETE_INVITATION_SQL, values: valid },
      ]);

      return changes[changes.length - 1] === 1;
    },

    async createInvitation(invitation, activity) {
      const statements: SqlStatement[] = [
        ...(invitation.replacesId === null
          ? []
          : deleteInvitationStatements(
              invitation.accountId,
              invitation.replacesId,
            )),
        {
          sql: INSERT_INVITATION_SQL,
          values: [
            invitation.id,
            invitation.accountId,
            invitation.email,
            invitation.tokenHash,
            invitation.invitedByUserId,
            invitation.createdAt,
            invitation.expiresAt,
          ],
        },
        ...invitation.entries.map((entry) => ({
          sql: INSERT_INVITATION_ACCESS_SQL,
          values: [invitation.id, entry.area, entry.level],
        })),
        activityInsert(activity),
      ];

      try {
        await database.batch(statements);

        return true;
      } catch (error) {
        const existing = await oneInvitation({
          sql: SELECT_INVITATION_BY_EMAIL_SQL,
          values: [invitation.accountId, invitation.email],
        });

        if (existing) return false;

        throw error;
      }
    },

    async deleteInvitation(accountId, id, activity) {
      const changes = await database.batch([
        activityInsert(activity, {
          sql: INVITATION_EXISTS_SQL,
          values: [accountId, id],
        }),
        ...deleteInvitationStatements(accountId, id),
      ]);

      return changes[changes.length - 1] === 1;
    },

    findInvitation(accountId, id) {
      return oneInvitation({
        sql: SELECT_INVITATION_SQL,
        values: [accountId, id],
      });
    },

    findInvitationByEmail(accountId, email) {
      return oneInvitation({
        sql: SELECT_INVITATION_BY_EMAIL_SQL,
        values: [accountId, email],
      });
    },

    findInvitationByToken(tokenHash) {
      return oneInvitation({
        sql: SELECT_INVITATION_BY_TOKEN_SQL,
        values: [tokenHash],
      });
    },

    async findMember(accountId, userId) {
      const [member] = await members(accountId, {
        sql: SELECT_MEMBER_SQL,
        values: [accountId, userId],
      });

      return member ?? null;
    },

    async findMembership(accountId, userId) {
      const rows = await database.query({
        sql: SELECT_MEMBERSHIP_SQL,
        values: [accountId, userId],
      });

      return rows.length > 0
        ? {
            name: optionalTextColumn(rows[0], 'name'),
            ownerUserId: textColumn(rows[0], 'owner_user_id'),
          }
        : null;
    },

    async isMemberEmail(accountId, email) {
      const rows = await database.query({
        sql: SELECT_MEMBER_EMAIL_SQL,
        values: [accountId, email],
      });

      return rows.length > 0;
    },

    async listAccounts(userId) {
      const rows = await database.query({
        sql: SELECT_ACCOUNTS_SQL,
        values: [userId],
      });

      const access = groupEntries(
        await database.query({
          sql: SELECT_USER_ACCESS_SQL,
          values: [userId],
        }),
        'account_id',
      );

      return rows.map((row) => {
        const id = textColumn(row, 'id');

        return {
          entries: access.get(id) ?? [],
          id,
          name: optionalTextColumn(row, 'name'),
          ownerUserId: textColumn(row, 'owner_user_id'),
        };
      });
    },

    listInvitations(accountId) {
      return invitations({ sql: SELECT_INVITATIONS_SQL, values: [accountId] });
    },

    listMembers(accountId) {
      return members(accountId, {
        sql: SELECT_MEMBERS_SQL,
        values: [accountId],
      });
    },

    async removeMember(accountId, userId, activity) {
      const changes = await database.batch([
        activityInsert(activity, {
          sql: MEMBERSHIP_EXISTS_SQL,
          values: [accountId, userId],
        }),
        { sql: DELETE_MEMBER_ACCESS_SQL, values: [accountId, userId] },
        { sql: DELETE_MEMBER_READS_SQL, values: [accountId, userId] },
        { sql: DELETE_MEMBERSHIP_SQL, values: [accountId, userId] },
      ]);

      return changes[changes.length - 1] === 1;
    },

    async renewInvitation(id, tokenHash, expiresAt, activity) {
      await database.batch([
        { sql: RENEW_INVITATION_SQL, values: [tokenHash, expiresAt, id] },
        activityInsert(activity),
      ]);
    },

    async setAccountName(accountId, name, activity) {
      await database.batch([
        { sql: UPDATE_ACCOUNT_NAME_SQL, values: [name, accountId] },
        activityInsert(activity),
      ]);
    },

    async setMemberAccess(accountId, userId, entries, activity) {
      if (entries.length === 0) return;

      await database.batch([
        ...entries.map((entry) => ({
          sql: UPSERT_MEMBER_ACCESS_SQL,
          values: [accountId, userId, entry.area, entry.level],
        })),
        activityInsert(activity),
      ]);
    },
  };
}
