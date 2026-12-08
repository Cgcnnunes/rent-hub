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

export const PROPERTY_TYPES = [
  'apartment',
  'house',
  'commercial',
  'garage',
  'land',
  'other',
] as const;

export type PropertyType = (typeof PROPERTY_TYPES)[number];

export const PROPERTY_NAME_MAXIMUM_LENGTH = 100;

export const PROPERTY_ADDRESS_MAXIMUM_LENGTH = 200;

export const BUILDING_NUMBER_MAXIMUM_LENGTH = 20;

export const FLOOR_DOOR_MAXIMUM_LENGTH = 40;

export const LOCALITY_MAXIMUM_LENGTH = 100;

export const PROPERTY_NOTES_MAXIMUM_LENGTH = 2000;

export const BEDROOMS_MAXIMUM = 99;

export const AREA_MAXIMUM_SQUARE_METERS = 100_000;

export const ROOM_NAME_MAXIMUM_LENGTH = 100;

export const TENANT_NAME_MAXIMUM_LENGTH = 150;

export interface PropertyFields {
  address: string;
  areaSquareMeters: number | null;
  bedrooms: number | null;
  buildingNumber: string | null;
  floorDoor: string | null;
  locality: string;
  name: string;
  notes: string | null;
  postalCode: string;
  type: PropertyType | null;
}

export interface Property extends PropertyFields {
  archivedAt: string | null;
  createdAt: string;
  id: string;
  roomCount: number;
  updatedAt: string;
}

export interface Room {
  archivedAt: string | null;
  createdAt: string;
  id: string;
  name: string;
  propertyId: string;
  updatedAt: string;
}

export interface PropertyDetail extends Property {
  rooms: Room[];
}

export interface TenantFields {
  email: string | null;
  name: string;
  nif: string | null;
  phone: string | null;
}

export interface Tenant extends TenantFields {
  archivedAt: string | null;
  createdAt: string;
  id: string;
  updatedAt: string;
}

export type PropertyRequest = Partial<PropertyFields>;

export interface RoomRequest {
  name: string;
}

export type TenantRequest = Partial<TenantFields>;

export type PropertyTenantRequest = TenantRequest | { tenantId: string };

export interface PropertyListResponse {
  data: Property[];
  page: Page;
}

export interface PropertyResponse {
  data: PropertyDetail;
}

export interface RoomResponse {
  data: Room;
}

export interface TenantListResponse {
  data: Tenant[];
  page: Page;
}

export interface TenantResponse {
  data: Tenant;
}
