'use client';

import {
  DEFAULT_PREFERENCES,
  HttpMethodEnum,
  HttpStatusEnum,
} from '@rent-hub/contracts';
import type {
  AccountSettings,
  AccountSummary,
  Preferences,
  Theme,
  UserSummary,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';

import {
  apiRequest,
  parseAccounts,
  parseNothing,
  parsePreferences,
  parseSettings,
  parseUser,
} from '../_lib/api';
import type { ApiFailure, ApiResult } from '../_lib/api';
import { changePassword } from '../_lib/auth-api';
import type { Outcome } from '../_lib/auth-api';
import { failureMessage } from '../_lib/messages';
import { PASSWORD_CHANGED_HASH, PagePathEnum } from '../_lib/paths';
import { ACCOUNT_STORAGE_KEY, THEME_STORAGE_KEY } from '../_lib/storage';

interface SessionData {
  accounts: AccountSummary[];
  preferences: Preferences;
  selectedId: string;
  user: UserSummary;
}

type SessionState =
  | { failure: ApiFailure; status: 'failed' }
  | { data: SessionData; status: 'ready' }
  | { status: 'loading' };

export interface Session {
  account: AccountSummary;
  accounts: AccountSummary[];
  changePassword(current: string, next: string): Promise<Outcome>;
  preferences: Preferences;
  previewTheme(theme: Theme | null): void;
  // Reads the account list again after memberships changed, keeping the selection when it still exists.
  reloadAccounts(): Promise<void>;
  renameAccount(name: string): Promise<ApiResult<AccountSettings>>;
  savePreferences(
    changes: Partial<Preferences>,
  ): Promise<ApiResult<Preferences>>;
  selectAccount(id: string): void;
  signOut(): Promise<void>;
  user: UserSummary;
}

const SessionContext = createContext<Session | null>(null);

const LOADING: SessionState = { status: 'loading' };

function forgetTheme(): void {
  window.localStorage.removeItem(THEME_STORAGE_KEY);

  document.documentElement.dataset.theme = DEFAULT_PREFERENCES.theme;
}

async function loadSession(): Promise<ApiResult<SessionData>> {
  const [user, accounts, preferences] = await Promise.all([
    apiRequest(HttpMethodEnum.GET, '/me', parseUser),
    apiRequest(HttpMethodEnum.GET, '/accounts', parseAccounts),
    apiRequest(HttpMethodEnum.GET, '/me/preferences', parsePreferences),
  ]);

  if (!user.ok) return user;

  if (!accounts.ok) return accounts;

  if (!preferences.ok) return preferences;

  const stored = window.localStorage.getItem(ACCOUNT_STORAGE_KEY);

  const selected =
    accounts.data.find((account) => account.id === stored) ?? accounts.data[0];

  return {
    data: {
      accounts: accounts.data,
      preferences: preferences.data,
      selectedId: selected?.id ?? '',
      user: user.data,
    },
    ok: true,
  };
}

export function useSession(): Session {
  const session = useContext(SessionContext);

  if (!session) throw new Error('The session is not available here');

  return session;
}

export function SessionProvider({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  const router = useRouter();

  const [state, setState] = useState<SessionState>(LOADING);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;

    void loadSession().then((result) => {
      if (!current) return;

      if (result.ok) {
        setState({ data: result.data, status: 'ready' });
      } else if (result.status === HttpStatusEnum.UNAUTHORIZED) {
        forgetTheme();

        router.replace(PagePathEnum.SIGN_IN);
      } else {
        setState({ failure: result, status: 'failed' });
      }
    });

    return () => {
      current = false;
    };
  }, [attempt, router]);

  const data = state.status === 'ready' ? state.data : null;

  const [preview, setPreview] = useState<Theme | null>(null);

  const savedTheme = data?.preferences.theme;

  const shownTheme = preview ?? savedTheme;

  useEffect(() => {
    if (savedTheme) window.localStorage.setItem(THEME_STORAGE_KEY, savedTheme);
  }, [savedTheme]);

  useEffect(() => {
    if (shownTheme) document.documentElement.dataset.theme = shownTheme;
  }, [shownTheme]);

  const update = useCallback((change: (data: SessionData) => SessionData) => {
    setState((previous) =>
      previous.status === 'ready'
        ? { data: change(previous.data), status: 'ready' }
        : previous,
    );
  }, []);

  const session = useMemo<Session | null>(() => {
    if (!data) return null;

    const account = data.accounts.find(
      (candidate) => candidate.id === data.selectedId,
    );

    if (!account) return null;

    return {
      account,
      accounts: data.accounts,

      async changePassword(current, next) {
        const result = await changePassword(current, next);

        // The API ended every session, so nothing of this one may stay in the browser.
        if (result.ok) {
          window.localStorage.removeItem(ACCOUNT_STORAGE_KEY);

          setPreview(null);

          forgetTheme();

          router.replace(`${PagePathEnum.SIGN_IN}${PASSWORD_CHANGED_HASH}`);
        }

        return result;
      },

      preferences: data.preferences,
      previewTheme: setPreview,

      async reloadAccounts() {
        const result = await apiRequest(
          HttpMethodEnum.GET,
          '/accounts',
          parseAccounts,
        );

        if (!result.ok) return;

        update((previous) => {
          const selected =
            result.data.find(
              (candidate) => candidate.id === previous.selectedId,
            ) ?? result.data[0];

          const selectedId = selected?.id ?? '';

          window.localStorage.setItem(ACCOUNT_STORAGE_KEY, selectedId);

          return { ...previous, accounts: result.data, selectedId };
        });
      },

      async renameAccount(name) {
        const result = await apiRequest(
          HttpMethodEnum.PATCH,
          `/accounts/${account.id}/settings`,
          parseSettings,
          { name },
        );

        if (result.ok) {
          update((previous) => ({
            ...previous,
            accounts: previous.accounts.map((candidate) =>
              candidate.id === account.id
                ? { ...candidate, name: result.data.name }
                : candidate,
            ),
          }));
        }

        return result;
      },

      async savePreferences(changes) {
        const result = await apiRequest(
          HttpMethodEnum.PATCH,
          '/me/preferences',
          parsePreferences,
          changes,
        );

        if (result.ok) {
          update((previous) => ({ ...previous, preferences: result.data }));
        }

        return result;
      },

      selectAccount(id) {
        window.localStorage.setItem(ACCOUNT_STORAGE_KEY, id);

        update((previous) => ({ ...previous, selectedId: id }));
      },

      async signOut() {
        await apiRequest(HttpMethodEnum.POST, '/auth/logout', parseNothing, {});

        window.localStorage.removeItem(ACCOUNT_STORAGE_KEY);

        setPreview(null);

        forgetTheme();

        router.replace(PagePathEnum.SIGN_IN);
      },

      user: data.user,
    };
  }, [data, router, update]);

  if (state.status === 'failed') {
    return (
      <main className="centered">
        <div className="notice notice--danger" role="alert">
          <p>{MESSAGES.sessionLoadFailed}</p>
          <p>{failureMessage(state.failure)}</p>
        </div>
        <button
          className="button"
          onClick={() => {
            setState(LOADING);

            setAttempt((previous) => previous + 1);
          }}
          type="button"
        >
          {MESSAGES.retry}
        </button>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="centered">
        <p role="status">{MESSAGES.loading}</p>
      </main>
    );
  }

  return (
    <SessionContext.Provider value={session}>
      {children}
    </SessionContext.Provider>
  );
}
