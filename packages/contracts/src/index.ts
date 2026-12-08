export interface HealthResponse {
  data: {
    status: 'ok';
  };
}

export interface FieldError {
  code: string;
  field: string;
}

export interface ErrorResponse {
  error: {
    code: string;
    details?: { fields: FieldError[] };
    message: string;
    requestId?: string;
  };
}

export interface AcceptedResponse {
  data: {
    status: 'accepted';
  };
}

export interface RegisterRequest {
  email: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface EmailRequest {
  email: string;
}

export interface ChallengeRequest {
  token: string;
}

export interface PasswordResetConfirmRequest {
  password: string;
  token: string;
}

export interface PasswordChangeRequest {
  currentPassword: string;
  newPassword: string;
}

export interface UserSummary {
  email: string;
  id: string;
}

export interface LoginResponse {
  data: {
    user: UserSummary;
  };
}

export interface AccountMembership {
  id: string;
  role: 'member' | 'owner';
}

export interface ProfileResponse {
  data: UserSummary & {
    accounts: AccountMembership[];
  };
}

export const ACCESS_LEVELS = ['no_access', 'viewer', 'editor'] as const;

export type AccessLevel = (typeof ACCESS_LEVELS)[number];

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

export type AreaAccess = Record<Area, AccessLevel>;

export type AccountRole = 'member' | 'owner';

export interface Page {
  nextCursor: string | null;
}

export interface AccountAccessResponse {
  data: {
    access: AreaAccess;
    role: AccountRole;
  };
}

export interface AccountSummary {
  access: AreaAccess;
  id: string;
  name: string | null;
  role: AccountRole;
}

export interface AccountListResponse {
  data: AccountSummary[];
  page: Page;
}

export interface Member {
  access: AreaAccess;
  email: string | null;
  joinedAt: string;
  role: AccountRole;
  userId: string;
}

export interface MemberResponse {
  data: Member;
}

export interface MemberListResponse {
  data: Member[];
  page: Page;
}

export interface Invitation {
  access: AreaAccess;
  createdAt: string;
  email: string;
  expired: boolean;
  expiresAt: string;
  id: string;
}

export interface InvitationResponse {
  data: Invitation;
}

export interface InvitationListResponse {
  data: Invitation[];
  page: Page;
}

export interface InvitationRequest {
  access?: Partial<AreaAccess>;
  email: string;
}

export interface MemberAccessRequest {
  access: Partial<AreaAccess>;
}

export interface InvitationAcceptedResponse {
  data: {
    accountId: string;
  };
}

export interface ResourceReference {
  resourceId: string;
  resourceType: string;
}

export interface DeletedItem extends ResourceReference {
  area: Area;
  associatedArea: Area | null;
  deletedAt: string;
  deletedByUserId: string;
  label: string;
  parent: ResourceReference | null;
  purgeAfter: string;
}

export interface DeletedItemListResponse {
  data: DeletedItem[];
  page: Page;
}

export interface ActivityEntry {
  action: string;
  actorUserId: string | null;
  area: Area | null;
  id: string;
  occurredAt: string;
  resourceId: string;
  resourceType: string;
}

export interface ActivityListResponse {
  data: ActivityEntry[];
  page: Page;
}

export interface AccountSettings {
  name: string | null;
}

export interface AccountSettingsResponse {
  data: AccountSettings;
}

export interface AccountSettingsRequest {
  name: string;
}

export const PASSWORD_MINIMUM_LENGTH = 12;

export const PASSWORD_MAXIMUM_LENGTH = 128;

export const THEMES = ['ledger', 'atlantic', 'bento', 'casa', 'dark'] as const;

export type Theme = (typeof THEMES)[number];

export const LOCALES = ['pt-PT'] as const;

export type Locale = (typeof LOCALES)[number];

export const DATE_FORMATS = ['DD/MM/YYYY', 'YYYY-MM-DD'] as const;

export type DateFormat = (typeof DATE_FORMATS)[number];

export interface Preferences {
  dateFormat: DateFormat;
  locale: Locale;
  theme: Theme;
  timeZone: string;
}

export const DEFAULT_PREFERENCES: Preferences = {
  dateFormat: 'DD/MM/YYYY',
  locale: 'pt-PT',
  theme: 'ledger',
  timeZone: 'Europe/Lisbon',
};

export interface PreferencesResponse {
  data: Preferences;
}

export type PreferencesRequest = Partial<Preferences>;
