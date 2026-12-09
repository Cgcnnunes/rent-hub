import type {
  AuthRepository,
  Credentials,
} from '../../application/auth/index.ts';

import { optionalTextColumn, textColumn } from './sql-database.ts';
import type { SqlDatabase, SqlRow } from './sql-database.ts';

const EMAIL_VERIFICATION_PURPOSE = 'email_verification';

const PASSWORD_RESET_PURPOSE = 'password_reset';

const CREDENTIAL_COLUMNS =
  'user_id, email, password_hash, email_verified_at FROM user_credentials';

const SELECT_CREDENTIALS_BY_EMAIL_SQL = `SELECT ${CREDENTIAL_COLUMNS} WHERE email = ?`;

const SELECT_CREDENTIALS_BY_USER_SQL = `SELECT ${CREDENTIAL_COLUMNS} WHERE user_id = ?`;

const INSERT_USER_SQL = 'INSERT INTO users (id, created_at) VALUES (?, ?)';

const INSERT_ACCOUNT_SQL =
  'INSERT INTO accounts (id, owner_user_id, created_at) VALUES (?, ?, ?)';

const INSERT_MEMBERSHIP_SQL =
  'INSERT INTO account_memberships (account_id, user_id, created_at) VALUES (?, ?, ?)';

const INSERT_CREDENTIALS_SQL = `
  INSERT INTO user_credentials (user_id, email, password_hash, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?)
`;

const DELETE_CHALLENGES_SQL =
  'DELETE FROM auth_challenges WHERE user_id = ? AND purpose = ?';

const INSERT_CHALLENGE_SQL = `
  INSERT INTO auth_challenges (id, token_hash, user_id, purpose, created_at, expires_at)
  VALUES (?, ?, ?, ?, ?, ?)
`;

const VALID_CHALLENGE_USER_SQL = `
  (SELECT user_id FROM auth_challenges
   WHERE token_hash = ? AND purpose = ? AND expires_at > ?)
`;

const VERIFY_EMAIL_SQL = `
  UPDATE user_credentials
  SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ?
  WHERE user_id = ${VALID_CHALLENGE_USER_SQL}
`;

const RESET_PASSWORD_SQL = `
  UPDATE user_credentials
  SET password_hash = ?, email_verified_at = COALESCE(email_verified_at, ?), updated_at = ?
  WHERE user_id = ${VALID_CHALLENGE_USER_SQL}
`;

const DELETE_SESSIONS_FOR_CHALLENGE_SQL = `DELETE FROM sessions WHERE user_id = ${VALID_CHALLENGE_USER_SQL}`;

const DELETE_CHALLENGE_SQL =
  'DELETE FROM auth_challenges WHERE token_hash = ? AND purpose = ?';

const UPDATE_PASSWORD_SQL =
  'UPDATE user_credentials SET password_hash = ?, updated_at = ? WHERE user_id = ?';

const DELETE_USER_SESSIONS_SQL = 'DELETE FROM sessions WHERE user_id = ?';

const DELETE_EXPIRED_SESSIONS_SQL =
  'DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?';

const INSERT_SESSION_SQL = `
  INSERT INTO sessions (id, token_hash, user_id, created_at, last_used_at, expires_at)
  VALUES (?, ?, ?, ?, ?, ?)
`;

const SELECT_SESSION_SQL = `
  SELECT s.id, s.user_id, s.last_used_at, s.expires_at, c.email, c.email_verified_at
  FROM sessions s JOIN user_credentials c ON c.user_id = s.user_id
  WHERE s.token_hash = ?
`;

const TOUCH_SESSION_SQL = 'UPDATE sessions SET last_used_at = ? WHERE id = ?';

const DELETE_SESSION_SQL = 'DELETE FROM sessions WHERE id = ?';

const SELECT_ACCOUNTS_SQL = `
  SELECT a.id, a.owner_user_id
  FROM account_memberships m JOIN accounts a ON a.id = m.account_id
  WHERE m.user_id = ?
  ORDER BY a.created_at, a.id
`;

function toCredentials(row: SqlRow): Credentials {
  return {
    email: textColumn(row, 'email'),
    emailVerifiedAt: optionalTextColumn(row, 'email_verified_at'),
    passwordHash: textColumn(row, 'password_hash'),
    userId: textColumn(row, 'user_id'),
  };
}

export function createSqlAuthRepository(database: SqlDatabase): AuthRepository {
  async function findCredentials(
    sql: string,
    value: string,
  ): Promise<Credentials | null> {
    const rows = await database.query({ sql, values: [value] });

    return rows.length > 0 ? toCredentials(rows[0]) : null;
  }

  return {
    async changePassword(userId, passwordHash, now) {
      await database.batch([
        { sql: UPDATE_PASSWORD_SQL, values: [passwordHash, now, userId] },
        { sql: DELETE_USER_SESSIONS_SQL, values: [userId] },
      ]);
    },

    async createSession(session) {
      await database.batch([
        {
          sql: DELETE_EXPIRED_SESSIONS_SQL,
          values: [session.userId, session.createdAt],
        },
        {
          sql: INSERT_SESSION_SQL,
          values: [
            session.id,
            session.tokenHash,
            session.userId,
            session.createdAt,
            session.createdAt,
            session.expiresAt,
          ],
        },
      ]);
    },

    async createUserWithAccount(user) {
      if (await findCredentials(SELECT_CREDENTIALS_BY_EMAIL_SQL, user.email)) {
        return false;
      }

      try {
        await database.batch([
          { sql: INSERT_USER_SQL, values: [user.userId, user.createdAt] },
          {
            sql: INSERT_ACCOUNT_SQL,
            values: [user.accountId, user.userId, user.createdAt],
          },
          {
            sql: INSERT_MEMBERSHIP_SQL,
            values: [user.accountId, user.userId, user.createdAt],
          },
          {
            sql: INSERT_CREDENTIALS_SQL,
            values: [
              user.userId,
              user.email,
              user.passwordHash,
              user.createdAt,
              user.createdAt,
            ],
          },
        ]);

        return true;
      } catch (error) {
        if (
          await findCredentials(SELECT_CREDENTIALS_BY_EMAIL_SQL, user.email)
        ) {
          return false;
        }

        throw error;
      }
    },

    async deleteSession(id) {
      await database.batch([{ sql: DELETE_SESSION_SQL, values: [id] }]);
    },

    async deleteSessionsForUser(userId) {
      await database.batch([
        { sql: DELETE_USER_SESSIONS_SQL, values: [userId] },
      ]);
    },

    findCredentialsByEmail(email) {
      return findCredentials(SELECT_CREDENTIALS_BY_EMAIL_SQL, email);
    },

    findCredentialsByUserId(userId) {
      return findCredentials(SELECT_CREDENTIALS_BY_USER_SQL, userId);
    },

    async findSession(tokenHash) {
      const rows = await database.query({
        sql: SELECT_SESSION_SQL,
        values: [tokenHash],
      });

      if (rows.length === 0) return null;

      const row = rows[0];

      return {
        email: textColumn(row, 'email'),
        emailVerifiedAt: optionalTextColumn(row, 'email_verified_at'),
        expiresAt: textColumn(row, 'expires_at'),
        id: textColumn(row, 'id'),
        lastUsedAt: textColumn(row, 'last_used_at'),
        userId: textColumn(row, 'user_id'),
      };
    },

    async listAccounts(userId) {
      const rows = await database.query({
        sql: SELECT_ACCOUNTS_SQL,
        values: [userId],
      });

      return rows.map((row) => ({
        id: textColumn(row, 'id'),
        ownerUserId: textColumn(row, 'owner_user_id'),
      }));
    },

    async replaceChallenge(challenge) {
      await database.batch([
        {
          sql: DELETE_CHALLENGES_SQL,
          values: [challenge.userId, challenge.purpose],
        },
        {
          sql: INSERT_CHALLENGE_SQL,
          values: [
            challenge.id,
            challenge.tokenHash,
            challenge.userId,
            challenge.purpose,
            challenge.createdAt,
            challenge.expiresAt,
          ],
        },
      ]);
    },

    async resetPassword(tokenHash, passwordHash, now) {
      const challenge = [tokenHash, PASSWORD_RESET_PURPOSE, now];

      const [, updated] = await database.batch([
        { sql: DELETE_SESSIONS_FOR_CHALLENGE_SQL, values: challenge },
        {
          sql: RESET_PASSWORD_SQL,
          values: [passwordHash, now, now, ...challenge],
        },
        {
          sql: DELETE_CHALLENGE_SQL,
          values: [tokenHash, PASSWORD_RESET_PURPOSE],
        },
      ]);

      return updated === 1;
    },

    async touchSession(id, now) {
      await database.batch([{ sql: TOUCH_SESSION_SQL, values: [now, id] }]);
    },

    async updatePasswordHash(userId, passwordHash, now) {
      await database.batch([
        { sql: UPDATE_PASSWORD_SQL, values: [passwordHash, now, userId] },
      ]);
    },

    async verifyEmail(tokenHash, now) {
      const challenge = [tokenHash, EMAIL_VERIFICATION_PURPOSE, now];

      const [updated] = await database.batch([
        { sql: VERIFY_EMAIL_SQL, values: [now, now, ...challenge] },
        {
          sql: DELETE_CHALLENGE_SQL,
          values: [tokenHash, EMAIL_VERIFICATION_PURPOSE],
        },
      ]);

      return updated === 1;
    },
  };
}
