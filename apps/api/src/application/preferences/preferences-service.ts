import { DEFAULT_PREFERENCES } from '@rent-hub/contracts';
import type { Preferences } from '@rent-hub/contracts';

import { storedPreferences } from '../../domain/index.ts';
import type { AuthenticatedUser, Clock } from '../auth/index.ts';

export interface StoredPreferences {
  dateFormat: string;
  locale: string;
  notifyOverdueRent: boolean;
  notifyRenewalReminders: boolean;
  theme: string;
  timeZone: string;
}

export interface PreferencesRepository {
  find(userId: string): Promise<StoredPreferences | null>;

  save(userId: string, preferences: Preferences, now: string): Promise<void>;
}

export interface PreferencesService {
  get(user: AuthenticatedUser): Promise<Preferences>;

  update(
    user: AuthenticatedUser,
    changes: Partial<Preferences>,
  ): Promise<Preferences>;
}

export function createPreferencesService(
  repository: PreferencesRepository,
  clock: Clock,
): PreferencesService {
  async function get(user: AuthenticatedUser): Promise<Preferences> {
    const stored = await repository.find(user.userId);

    return stored ? storedPreferences(stored) : DEFAULT_PREFERENCES;
  }

  return {
    get,

    async update(user, changes) {
      const preferences = { ...(await get(user)), ...changes };

      await repository.save(
        user.userId,
        preferences,
        clock.now().toISOString(),
      );

      return preferences;
    },
  };
}
