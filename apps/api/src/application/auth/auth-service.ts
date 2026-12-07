import {
  accountExistsEmail,
  passwordChangedEmail,
  passwordResetEmail,
  verificationEmail,
} from './auth-emails.ts';
import {
  CONFIRM_CLIENT_LIMIT,
  EMAIL_ADDRESS_DAY_LIMIT,
  EMAIL_ADDRESS_MINUTE_LIMIT,
  EMAIL_CLIENT_LIMIT,
  EMAIL_VERIFICATION_SECONDS,
  LOGIN_CLIENT_LIMIT,
  LOGIN_FAILURE_LIMIT,
  MILLISECONDS_PER_SECOND,
  PASSWORD_RESET_SECONDS,
  REGISTER_CLIENT_LIMIT,
  SESSION_ABSOLUTE_SECONDS,
  SESSION_IDLE_SECONDS,
  SESSION_TOUCH_INTERVAL_SECONDS,
} from './auth-policy.ts';
import type { RateLimit } from './auth-policy.ts';
import type {
  AuthRepository,
  ChallengePurpose,
  Clock,
  EmailSender,
  PasswordHasher,
  RateLimiter,
  Secrets,
} from './ports.ts';

const EMAIL_VERIFICATION_PURPOSE: ChallengePurpose = 'email_verification';

const PASSWORD_RESET_PURPOSE: ChallengePurpose = 'password_reset';

const UNKNOWN_CLIENT = 'unknown';

const KEY_SEPARATOR = ':';

const DUMMY_PASSWORD = 'timing-equalization-only';

const OWNER_ROLE = 'owner';

const MEMBER_ROLE = 'member';

export interface AuthDependencies {
  appOrigin: string;
  clock: Clock;
  emailSender: EmailSender;
  passwordHasher: PasswordHasher;
  rateLimiter: RateLimiter;
  repository: AuthRepository;
  secrets: Secrets;
}

export interface AuthenticatedUser {
  email: string;
  sessionId: string;
  userId: string;
}

export interface Limited {
  kind: 'limited';
  retryAfterSeconds: number;
}

export type LoginResult =
  | Limited
  | { kind: 'invalid' }
  | { kind: 'unverified' }
  | {
      kind: 'success';
      maxAgeSeconds: number;
      token: string;
      user: { email: string; id: string };
    };

export type AcceptedResult = Limited | { kind: 'accepted' };

export type ConfirmResult =
  Limited | { kind: 'confirmed' } | { kind: 'invalid' };

export type PasswordChangeResult = { kind: 'changed' } | { kind: 'invalid' };

export interface Profile {
  accounts: { id: string; role: 'member' | 'owner' }[];
  email: string;
  id: string;
}

export interface AuthService {
  authenticate(token: string): Promise<AuthenticatedUser | null>;

  changePassword(
    user: AuthenticatedUser,
    currentPassword: string,
    newPassword: string,
  ): Promise<PasswordChangeResult>;

  confirmEmail(
    token: string,
    clientAddress: string | null,
  ): Promise<ConfirmResult>;

  confirmPasswordReset(
    token: string,
    password: string,
    clientAddress: string | null,
  ): Promise<ConfirmResult>;

  getProfile(user: AuthenticatedUser): Promise<Profile>;

  login(
    email: string,
    password: string,
    clientAddress: string | null,
  ): Promise<LoginResult>;

  logout(user: AuthenticatedUser): Promise<void>;

  logoutAll(user: AuthenticatedUser): Promise<void>;

  register(
    email: string,
    password: string,
    clientAddress: string | null,
  ): Promise<AcceptedResult>;

  requestPasswordReset(
    email: string,
    clientAddress: string | null,
  ): Promise<AcceptedResult>;

  resendVerification(
    email: string,
    clientAddress: string | null,
  ): Promise<AcceptedResult>;
}

function addSeconds(date: Date, seconds: number): Date {
  return new Date(date.getTime() + seconds * MILLISECONDS_PER_SECOND);
}

function retryAfter(limit: RateLimit, now: Date): number {
  const nowSeconds = Math.floor(now.getTime() / MILLISECONDS_PER_SECOND);

  return limit.windowSeconds - (nowSeconds % limit.windowSeconds);
}

export function createAuthService(dependencies: AuthDependencies): AuthService {
  const {
    appOrigin,
    clock,
    emailSender,
    passwordHasher,
    rateLimiter,
    repository,
    secrets,
  } = dependencies;

  let dummyHash: Promise<string> | undefined;

  async function limitKey(limit: RateLimit, subject: string): Promise<string> {
    return `${limit.scope}${KEY_SEPARATOR}${await secrets.hashIdentifier(subject)}`;
  }

  async function exceeds(
    limit: RateLimit,
    subject: string,
    now: Date,
  ): Promise<boolean> {
    const count = await rateLimiter.increment(
      await limitKey(limit, subject),
      limit.windowSeconds,
      now,
    );

    return count > limit.limit;
  }

  function limited(limit: RateLimit, now: Date): Limited {
    return { kind: 'limited', retryAfterSeconds: retryAfter(limit, now) };
  }

  async function addressAllowed(email: string, now: Date): Promise<boolean> {
    const overMinute = await exceeds(EMAIL_ADDRESS_MINUTE_LIMIT, email, now);

    const overDay = await exceeds(EMAIL_ADDRESS_DAY_LIMIT, email, now);

    return !overMinute && !overDay;
  }

  async function sendChallenge(
    userId: string,
    email: string,
    purpose: ChallengePurpose,
    now: Date,
  ): Promise<void> {
    const token = secrets.createToken();

    const lifetime =
      purpose === EMAIL_VERIFICATION_PURPOSE
        ? EMAIL_VERIFICATION_SECONDS
        : PASSWORD_RESET_SECONDS;

    await repository.replaceChallenge({
      createdAt: now.toISOString(),
      expiresAt: addSeconds(now, lifetime).toISOString(),
      id: secrets.createId(),
      purpose,
      tokenHash: await secrets.hashToken(token),
      userId,
    });

    await emailSender.send(
      purpose === EMAIL_VERIFICATION_PURPOSE
        ? verificationEmail(email, appOrigin, token)
        : passwordResetEmail(email, appOrigin, token),
    );
  }

  async function verifyDummy(password: string): Promise<void> {
    dummyHash ??= passwordHasher.hash(DUMMY_PASSWORD);

    await passwordHasher.verify(password, await dummyHash);
  }

  return {
    async authenticate(token) {
      const session = await repository.findSession(
        await secrets.hashToken(token),
      );

      if (!session || session.emailVerifiedAt === null) return null;

      const now = clock.now();

      const lastUsed = new Date(session.lastUsedAt);

      if (
        new Date(session.expiresAt) <= now ||
        addSeconds(lastUsed, SESSION_IDLE_SECONDS) <= now
      ) {
        await repository.deleteSession(session.id);

        return null;
      }

      if (addSeconds(lastUsed, SESSION_TOUCH_INTERVAL_SECONDS) <= now) {
        await repository.touchSession(session.id, now.toISOString());
      }

      return {
        email: session.email,
        sessionId: session.id,
        userId: session.userId,
      };
    },

    async changePassword(user, currentPassword, newPassword) {
      const credentials = await repository.findCredentialsByUserId(user.userId);

      if (
        !credentials ||
        !(await passwordHasher.verify(
          currentPassword,
          credentials.passwordHash,
        ))
      ) {
        return { kind: 'invalid' };
      }

      await repository.changePassword(
        user.userId,
        await passwordHasher.hash(newPassword),
        clock.now().toISOString(),
      );

      await emailSender.send(passwordChangedEmail(credentials.email));

      return { kind: 'changed' };
    },

    async confirmEmail(token, clientAddress) {
      const now = clock.now();

      if (
        await exceeds(
          CONFIRM_CLIENT_LIMIT,
          clientAddress ?? UNKNOWN_CLIENT,
          now,
        )
      ) {
        return limited(CONFIRM_CLIENT_LIMIT, now);
      }

      const verified = await repository.verifyEmail(
        await secrets.hashToken(token),
        now.toISOString(),
      );

      return { kind: verified ? 'confirmed' : 'invalid' };
    },

    async confirmPasswordReset(token, password, clientAddress) {
      const now = clock.now();

      if (
        await exceeds(
          CONFIRM_CLIENT_LIMIT,
          clientAddress ?? UNKNOWN_CLIENT,
          now,
        )
      ) {
        return limited(CONFIRM_CLIENT_LIMIT, now);
      }

      const reset = await repository.resetPassword(
        await secrets.hashToken(token),
        await passwordHasher.hash(password),
        now.toISOString(),
      );

      return { kind: reset ? 'confirmed' : 'invalid' };
    },

    async getProfile(user) {
      const accounts = await repository.listAccounts(user.userId);

      return {
        accounts: accounts.map((account) => ({
          id: account.id,
          role: account.ownerUserId === user.userId ? OWNER_ROLE : MEMBER_ROLE,
        })),
        email: user.email,
        id: user.userId,
      };
    },

    async login(email, password, clientAddress) {
      const now = clock.now();

      if (
        await exceeds(LOGIN_CLIENT_LIMIT, clientAddress ?? UNKNOWN_CLIENT, now)
      ) {
        return limited(LOGIN_CLIENT_LIMIT, now);
      }

      const failureKey = await limitKey(LOGIN_FAILURE_LIMIT, email);

      const failures = await rateLimiter.count(
        failureKey,
        LOGIN_FAILURE_LIMIT.windowSeconds,
        now,
      );

      if (failures >= LOGIN_FAILURE_LIMIT.limit) {
        return limited(LOGIN_FAILURE_LIMIT, now);
      }

      const credentials = await repository.findCredentialsByEmail(email);

      if (!credentials) await verifyDummy(password);

      if (
        !credentials ||
        !(await passwordHasher.verify(password, credentials.passwordHash))
      ) {
        await rateLimiter.increment(
          failureKey,
          LOGIN_FAILURE_LIMIT.windowSeconds,
          now,
        );

        return { kind: 'invalid' };
      }

      if (credentials.emailVerifiedAt === null) return { kind: 'unverified' };

      if (passwordHasher.needsRehash(credentials.passwordHash)) {
        await repository.updatePasswordHash(
          credentials.userId,
          await passwordHasher.hash(password),
          now.toISOString(),
        );
      }

      const token = secrets.createToken();

      await repository.createSession({
        createdAt: now.toISOString(),
        expiresAt: addSeconds(now, SESSION_ABSOLUTE_SECONDS).toISOString(),
        id: secrets.createId(),
        tokenHash: await secrets.hashToken(token),
        userId: credentials.userId,
      });

      return {
        kind: 'success',
        maxAgeSeconds: SESSION_ABSOLUTE_SECONDS,
        token,
        user: { email: credentials.email, id: credentials.userId },
      };
    },

    async logout(user) {
      await repository.deleteSession(user.sessionId);
    },

    async logoutAll(user) {
      await repository.deleteSessionsForUser(user.userId);
    },

    async register(email, password, clientAddress) {
      const now = clock.now();

      if (
        await exceeds(
          REGISTER_CLIENT_LIMIT,
          clientAddress ?? UNKNOWN_CLIENT,
          now,
        )
      ) {
        return limited(REGISTER_CLIENT_LIMIT, now);
      }

      const passwordHash = await passwordHasher.hash(password);

      const userId = secrets.createId();

      const created = await repository.createUserWithAccount({
        accountId: secrets.createId(),
        createdAt: now.toISOString(),
        email,
        passwordHash,
        userId,
      });

      if (!(await addressAllowed(email, now))) return { kind: 'accepted' };

      if (created) {
        await sendChallenge(userId, email, EMAIL_VERIFICATION_PURPOSE, now);

        return { kind: 'accepted' };
      }

      const existing = await repository.findCredentialsByEmail(email);

      if (existing && existing.emailVerifiedAt === null) {
        await sendChallenge(
          existing.userId,
          email,
          EMAIL_VERIFICATION_PURPOSE,
          now,
        );
      } else if (existing) {
        await emailSender.send(accountExistsEmail(email));
      }

      return { kind: 'accepted' };
    },

    async requestPasswordReset(email, clientAddress) {
      const now = clock.now();

      if (
        await exceeds(EMAIL_CLIENT_LIMIT, clientAddress ?? UNKNOWN_CLIENT, now)
      ) {
        return limited(EMAIL_CLIENT_LIMIT, now);
      }

      if (!(await addressAllowed(email, now))) return { kind: 'accepted' };

      const credentials = await repository.findCredentialsByEmail(email);

      if (credentials) {
        await sendChallenge(
          credentials.userId,
          email,
          PASSWORD_RESET_PURPOSE,
          now,
        );
      }

      return { kind: 'accepted' };
    },

    async resendVerification(email, clientAddress) {
      const now = clock.now();

      if (
        await exceeds(EMAIL_CLIENT_LIMIT, clientAddress ?? UNKNOWN_CLIENT, now)
      ) {
        return limited(EMAIL_CLIENT_LIMIT, now);
      }

      if (!(await addressAllowed(email, now))) return { kind: 'accepted' };

      const credentials = await repository.findCredentialsByEmail(email);

      if (credentials && credentials.emailVerifiedAt === null) {
        await sendChallenge(
          credentials.userId,
          email,
          EMAIL_VERIFICATION_PURPOSE,
          now,
        );
      }

      return { kind: 'accepted' };
    },
  };
}
