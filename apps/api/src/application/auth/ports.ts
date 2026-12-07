export interface Clock {
  now(): Date;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;

  needsRehash(stored: string): boolean;

  verify(password: string, stored: string): Promise<boolean>;
}

export interface Secrets {
  createId(): string;

  createToken(): string;

  hashIdentifier(value: string): Promise<string>;

  hashToken(token: string): Promise<string>;
}

export interface EmailMessage {
  subject: string;
  text: string;
  to: string;
}

export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

export interface RateLimiter {
  count(key: string, windowSeconds: number, now: Date): Promise<number>;

  increment(key: string, windowSeconds: number, now: Date): Promise<number>;
}

export type ChallengePurpose = 'email_verification' | 'password_reset';

export interface Credentials {
  email: string;
  emailVerifiedAt: string | null;
  passwordHash: string;
  userId: string;
}

export interface NewUser {
  accountId: string;
  createdAt: string;
  email: string;
  passwordHash: string;
  userId: string;
}

export interface NewChallenge {
  createdAt: string;
  expiresAt: string;
  id: string;
  purpose: ChallengePurpose;
  tokenHash: string;
  userId: string;
}

export interface NewSession {
  createdAt: string;
  expiresAt: string;
  id: string;
  tokenHash: string;
  userId: string;
}

export interface SessionRecord {
  email: string;
  emailVerifiedAt: string | null;
  expiresAt: string;
  id: string;
  lastUsedAt: string;
  userId: string;
}

export interface AccountRecord {
  id: string;
  ownerUserId: string;
}

export interface AuthRepository {
  changePassword(
    userId: string,
    passwordHash: string,
    now: string,
  ): Promise<void>;

  createSession(session: NewSession): Promise<void>;

  createUserWithAccount(user: NewUser): Promise<boolean>;

  deleteSession(id: string): Promise<void>;

  deleteSessionsForUser(userId: string): Promise<void>;

  findCredentialsByEmail(email: string): Promise<Credentials | null>;

  findCredentialsByUserId(userId: string): Promise<Credentials | null>;

  findSession(tokenHash: string): Promise<SessionRecord | null>;

  listAccounts(userId: string): Promise<AccountRecord[]>;

  replaceChallenge(challenge: NewChallenge): Promise<void>;

  resetPassword(
    tokenHash: string,
    passwordHash: string,
    now: string,
  ): Promise<boolean>;

  touchSession(id: string, now: string): Promise<void>;

  updatePasswordHash(
    userId: string,
    passwordHash: string,
    now: string,
  ): Promise<void>;

  verifyEmail(tokenHash: string, now: string): Promise<boolean>;
}
