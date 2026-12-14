import { MediaTypeEnum } from './http.ts';
import { CURRENCY } from './region.ts';
import { MONTHS_PER_YEAR } from './time.ts';
import { TOKEN_PATTERN } from './validation.ts';

export * from './http.ts';
export * from './region.ts';
export * from './time.ts';
export * from './validation.ts';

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
    details?: {
      balances?: DepositBalanceDetails;
      conflicts?: ContractConflict[];
      fields: FieldError[];
    };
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
  role: AccountRole;
}

export interface ProfileResponse {
  data: UserSummary & {
    accounts: AccountMembership[];
  };
}

// Keys are declared in the order the values are listed and offered.
export const AccessLevelEnum = {
  NO_ACCESS: 'no_access',
  VIEWER: 'viewer',
  EDITOR: 'editor',
} as const;

export type AccessLevel = (typeof AccessLevelEnum)[keyof typeof AccessLevelEnum];

export const ACCESS_LEVELS: readonly AccessLevel[] = Object.values(AccessLevelEnum);

// Keys are declared in the order the values are listed and offered.
export const AreaEnum = {
  PROPERTIES: 'properties',
  TENANTS: 'tenants',
  CONTRACTS: 'contracts',
  PAYMENTS: 'payments',
  EXPENSES: 'expenses',
  MAINTENANCE: 'maintenance',
  DOCUMENTS: 'documents',
  NOTIFICATIONS: 'notifications',
  ACTIVITY: 'activity',
} as const;

export type Area = (typeof AreaEnum)[keyof typeof AreaEnum];

export const AREAS: readonly Area[] = Object.values(AreaEnum);

export type AreaAccess = Record<Area, AccessLevel>;

export const AccountRoleEnum = {
  MEMBER: 'member',
  OWNER: 'owner',
} as const;

export type AccountRole = (typeof AccountRoleEnum)[keyof typeof AccountRoleEnum];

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

// What happened to a resource, in an activity entry.
export const ActivityActionEnum = {
  ACCOUNT_SETTINGS_CHANGED: 'account_settings_changed',
  ARCHIVED: 'archived',
  CANCELLED: 'cancelled',
  CREATED: 'created',
  DELETED: 'deleted',
  EARLY_END_REMOVED: 'early_end_removed',
  ENDED_EARLY: 'ended_early',
  EXPENSE_LINKED: 'expense_linked',
  EXPENSE_UNLINKED: 'expense_unlinked',
  INVITATION_ACCEPTED: 'invitation_accepted',
  INVITATION_CREATED: 'invitation_created',
  INVITATION_RESENT: 'invitation_resent',
  INVITATION_REVOKED: 'invitation_revoked',
  MEMBER_ACCESS_CHANGED: 'member_access_changed',
  MEMBER_REMOVED: 'member_removed',
  NON_RENEWAL_RECORDED: 'non_renewal_recorded',
  NON_RENEWAL_REMOVED: 'non_renewal_removed',
  PURGED: 'purged',
  REDUCTION_ADDED: 'reduction_added',
  REDUCTION_CHANGED: 'reduction_changed',
  REDUCTION_REMOVED: 'reduction_removed',
  RENEWAL_CONFIRMED: 'renewal_confirmed',
  RENEWAL_UNDONE: 'renewal_undone',
  RENT_CHANGE_APPLIED: 'rent_change_applied',
  RENT_GENERATED: 'rent_generated',
  RENT_PERIOD_REENABLED: 'rent_period_reenabled',
  RENT_SCHEDULE_CHANGED: 'rent_schedule_changed',
  RESTORED: 'restored',
  RETURNED_TO_DRAFT: 'returned_to_draft',
  SIGNED: 'signed',
  TENANT_LINKED: 'tenant_linked',
  TENANT_UNLINKED: 'tenant_unlinked',
  UNARCHIVED: 'unarchived',
  UPDATED: 'updated',
} as const;

export type ActivityAction = (typeof ActivityActionEnum)[keyof typeof ActivityActionEnum];

export const ACTIVITY_ACTIONS: readonly ActivityAction[] = Object.values(ActivityActionEnum);

// The kind of resource an activity entry or a deleted item is about.
export const ActivityResourceEnum = {
  ACCOUNT: 'account',
  CONTRACT: 'contract',
  DEPOSIT_MOVEMENT: 'deposit_movement',
  DOCUMENT: 'document',
  EXPECTED_RENT: 'expected_rent',
  EXPENSE: 'expense',
  INVITATION: 'invitation',
  MAINTENANCE: 'maintenance',
  MEMBER: 'member',
  PROPERTY: 'property',
  RENT_CHANGE: 'rent_change',
  RENT_RECEIPT: 'rent_receipt',
  ROOM: 'room',
  TENANT: 'tenant',
} as const;

export type ActivityResource = (typeof ActivityResourceEnum)[keyof typeof ActivityResourceEnum];

export const ACTIVITY_RESOURCES: readonly ActivityResource[] = Object.values(ActivityResourceEnum);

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

// Keys are declared in the order the values are listed and offered.
export const ThemeEnum = {
  LEDGER: 'ledger',
  ATLANTIC: 'atlantic',
  BENTO: 'bento',
  CASA: 'casa',
  DARK: 'dark',
} as const;

export type Theme = (typeof ThemeEnum)[keyof typeof ThemeEnum];

export const THEMES: readonly Theme[] = Object.values(ThemeEnum);

// Keys are declared in the order the values are listed and offered.
export const LocaleEnum = {
  PT_PT: 'pt-PT',
} as const;

export type Locale = (typeof LocaleEnum)[keyof typeof LocaleEnum];

export const LOCALES: readonly Locale[] = Object.values(LocaleEnum);

// Keys are declared in the order the values are listed and offered.
export const DateFormatEnum = {
  DD_MM_YYYY: 'DD/MM/YYYY',
  YYYY_MM_DD: 'YYYY-MM-DD',
} as const;

export type DateFormat = (typeof DateFormatEnum)[keyof typeof DateFormatEnum];

export const DATE_FORMATS: readonly DateFormat[] = Object.values(DateFormatEnum);

export interface Preferences {
  dateFormat: DateFormat;
  locale: Locale;
  // Whether this person is told about overdue rent.
  notifyOverdueRent: boolean;
  // Whether this person is reminded of renewal notice deadlines.
  notifyRenewalReminders: boolean;
  theme: Theme;
  timeZone: string;
}

export const DEFAULT_PREFERENCES: Preferences = {
  dateFormat: 'DD/MM/YYYY',
  locale: 'pt-PT',
  notifyOverdueRent: true,
  notifyRenewalReminders: true,
  theme: 'ledger',
  timeZone: 'Europe/Lisbon',
};

export interface PreferencesResponse {
  data: Preferences;
}

export type PreferencesRequest = Partial<Preferences>;

// Keys are declared in the order the values are listed and offered.
export const PropertyTypeEnum = {
  APARTMENT: 'apartment',
  HOUSE: 'house',
  COMMERCIAL: 'commercial',
  GARAGE: 'garage',
  LAND: 'land',
  OTHER: 'other',
} as const;

export type PropertyType = (typeof PropertyTypeEnum)[keyof typeof PropertyTypeEnum];

export const PROPERTY_TYPES: readonly PropertyType[] = Object.values(PropertyTypeEnum);

export const ACCOUNT_NAME_MAXIMUM_LENGTH = 100;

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

// Keys are declared in the order the values are listed and offered.
export const ContractStatusEnum = {
  DRAFT: 'draft',
  SIGNED: 'signed',
  ENDED: 'ended',
  ENDED_EARLY: 'ended_early',
  CANCELLED: 'cancelled',
} as const;

export type ContractStatus = (typeof ContractStatusEnum)[keyof typeof ContractStatusEnum];

export const CONTRACT_STATUSES: readonly ContractStatus[] = Object.values(ContractStatusEnum);

// Keys are declared in the order the values are listed and offered.
export const PetAnswerEnum = {
  YES: 'yes',
  NO: 'no',
  UNKNOWN: 'unknown',
} as const;

export type PetAnswer = (typeof PetAnswerEnum)[keyof typeof PetAnswerEnum];

export const PET_ANSWERS: readonly PetAnswer[] = Object.values(PetAnswerEnum);

// Keys are declared in the order the values are listed and offered.
export const RentFrequencyEnum = {
  WEEKLY: 'weekly',
  MONTHLY: 'monthly',
  QUARTERLY: 'quarterly',
  SEMIANNUAL: 'semiannual',
  YEARLY: 'yearly',
} as const;

export type RentFrequency = (typeof RentFrequencyEnum)[keyof typeof RentFrequencyEnum];

export const RENT_FREQUENCIES: readonly RentFrequency[] = Object.values(RentFrequencyEnum);

// Keys are declared in the order the values are listed and offered.
export const RenewalStateEnum = {
  NONE: 'none',
  UPCOMING: 'upcoming',
  NON_RENEWAL_RECORDED: 'non_renewal_recorded',
} as const;

export type RenewalState = (typeof RenewalStateEnum)[keyof typeof RenewalStateEnum];

export const RENEWAL_STATES: readonly RenewalState[] = Object.values(RenewalStateEnum);

export const OCCUPANTS_MAXIMUM = 99;

export const CONTRACT_AMOUNT_MAXIMUM = 100_000_000;

export const RENEWAL_MONTHS_MAXIMUM = 120;

export const CONTRACT_SIGNERS_MAXIMUM = 20;

// The days before the notice deadline on which a new contract reminds members.
const FIRST_REMINDER_DAYS_BEFORE = 60;

const SECOND_REMINDER_DAYS_BEFORE = 30;

const LAST_REMINDER_DAYS_BEFORE = 7;

export const DEFAULT_NOTICE_REMINDER_DAYS: readonly number[] = [
  FIRST_REMINDER_DAYS_BEFORE,
  SECOND_REMINDER_DAYS_BEFORE,
  LAST_REMINDER_DAYS_BEFORE,
];

// The most days before the notice deadline a reminder can be.
export const NOTICE_REMINDER_DAYS_MAXIMUM = 365;

// The most reminders one notice deadline can have.
export const NOTICE_REMINDERS_MAXIMUM = 5;

// Dates are calendar days as YYYY-MM-DD, and both ends of a period are inclusive. Amounts are euro cents.
export interface ContractFields {
  children: number | null;
  depositAmount: number | null;
  endDate: string;
  noticeDeadline: string | null;
  // Days before the notice deadline on which members are reminded, largest first; empty turns reminders off.
  noticeReminderDays: number[];
  otherAdults: number | null;
  pets: PetAnswer;
  propertyId: string;
  renewalMonths: number | null;
  rentAmount: number | null;
  rentFrequency: RentFrequency | null;
  roomId: string | null;
  startDate: string;
  tenantIds: string[];
}

export type ContractRequest = Partial<ContractFields>;

export interface DatePeriod {
  endDate: string;
  startDate: string;
}

// The name is null when the caller may not read the area the record belongs to.
export interface ContractParty {
  id: string;
  name: string | null;
}

export interface ContractPeriod extends DatePeriod {
  confirmedAt: string;
  sequence: number;
}

export interface NonRenewal {
  intendedEndDate: string;
  noticeSentDate: string;
}

// One reminder of the notice deadline. A reminder that has passed is shown as a warning at once.
export interface NoticeReminder {
  date: string;
  daysBefore: number;
  passed: boolean;
}

export interface ContractRenewal {
  nonRenewal: NonRenewal | null;
  proposed: DatePeriod | null;
  state: RenewalState;
}

export interface Contract extends Omit<ContractFields, 'propertyId' | 'roomId' | 'tenantIds'> {
  cancelledAt: string | null;
  createdAt: string;
  currency: typeof CURRENCY;
  // The scheduled end: the signed end date, or the end of the last confirmed renewal.
  currentEndDate: string;
  earlyEndDate: string | null;
  // The day the space is occupied until: the early end when recorded, otherwise the scheduled end.
  effectiveEndDate: string;
  id: string;
  // The reminders of the notice deadline, earliest first; empty without a deadline or reminders.
  noticeReminders: NoticeReminder[];
  periods: ContractPeriod[];
  property: ContractParty;
  renewal: ContractRenewal;
  room: ContractParty | null;
  signedAt: string | null;
  signers: ContractParty[];
  status: ContractStatus;
  updatedAt: string;
}

export interface ContractListResponse {
  data: Contract[];
  page: Page;
}

export interface ContractResponse {
  data: Contract;
}

export interface EarlyEndRequest {
  date: string;
}

export interface RenewalConfirmationRequest {
  noticeDeadline?: string | null;
  renewalMonths?: number | null;
}

// Another signed contract, or its unresolved renewal, that holds the same space on overlapping days.
export interface ContractConflict extends DatePeriod {
  contractId: string;
  pendingRenewal: boolean;
  roomId: string | null;
}

// Open: nothing settled and not yet late. Partial: partly settled and not yet late.
// Overdue: an amount remains after the due date. Settled: nothing remains.
// Keys are declared in the order the values are listed and offered.
export const RentStatusEnum = {
  OPEN: 'open',
  PARTIAL: 'partial',
  OVERDUE: 'overdue',
  SETTLED: 'settled',
} as const;

export type RentStatus = (typeof RentStatusEnum)[keyof typeof RentStatusEnum];

export const RENT_STATUSES: readonly RentStatus[] = Object.values(RentStatusEnum);

// Keys are declared in the order the values are listed and offered.
export const PaymentMethodEnum = {
  BANK_TRANSFER: 'bank_transfer',
  CASH: 'cash',
  MB_WAY: 'mb_way',
  CHEQUE: 'cheque',
  DIRECT_DEBIT: 'direct_debit',
  OTHER: 'other',
} as const;

export type PaymentMethod = (typeof PaymentMethodEnum)[keyof typeof PaymentMethodEnum];

export const PAYMENT_METHODS: readonly PaymentMethod[] = Object.values(PaymentMethodEnum);

// Keys are declared in the order the values are listed and offered.
export const RentHistorySubjectEnum = {
  EXPECTED_RENT: 'expected_rent',
  RENT_RECEIPT: 'rent_receipt',
  RENT_REDUCTION: 'rent_reduction',
  RENT_ALLOCATION: 'rent_allocation',
  DEPOSIT_MOVEMENT: 'deposit_movement',
} as const;

export type RentHistorySubject =
  (typeof RentHistorySubjectEnum)[keyof typeof RentHistorySubjectEnum];

export const RENT_HISTORY_SUBJECTS: readonly RentHistorySubject[] =
  Object.values(RentHistorySubjectEnum);

// Keys are declared in the order the values are listed and offered.
export const RentHistoryActionEnum = {
  ADDED: 'added',
  CHANGED: 'changed',
  REMOVED: 'removed',
} as const;

export type RentHistoryAction = (typeof RentHistoryActionEnum)[keyof typeof RentHistoryActionEnum];

export const RENT_HISTORY_ACTIONS: readonly RentHistoryAction[] =
  Object.values(RentHistoryActionEnum);

export const RENT_NOTE_MAXIMUM_LENGTH = 500;

export const RECEIPT_ALLOCATIONS_MAXIMUM = 60;

// The period is the time the rent covers; the due date is a separate day. Amounts are euro cents.
export interface ExpectedRentFields {
  amount: number;
  dueDate: string;
  note: string | null;
  periodEnd: string;
  periodStart: string;
}

export type ExpectedRentRequest = Partial<ExpectedRentFields>;

export interface RentReductionFields {
  amount: number;
  explanation: string;
}

export type RentReductionRequest = Partial<RentReductionFields>;

export interface RentReduction extends RentReductionFields {
  createdAt: string;
  id: string;
  updatedAt: string;
}

export interface RentAllocation {
  amount: number;
  expectedRentId: string;
  receiptId: string;
}

export interface ExpectedRent extends ExpectedRentFields {
  allocatedAmount: number;
  allocations: RentAllocation[];
  createdAt: string;
  id: string;
  reducedAmount: number;
  reductions: RentReduction[];
  // The amount less the allocations and the reductions.
  remainingAmount: number;
  status: RentStatus;
  updatedAt: string;
}

export interface AllocationRequest {
  amount: number;
  expectedRentId: string;
}

export interface RentReceiptFields {
  amount: number;
  method: PaymentMethod | null;
  note: string | null;
  receivedDate: string;
}

// With allocations, the list replaces every allocation of the receipt; without, they stay as they are.
export interface RentReceiptRequest extends Partial<RentReceiptFields> {
  allocations?: AllocationRequest[];
}

export interface RentReceipt extends RentReceiptFields {
  allocatedAmount: number;
  allocations: RentAllocation[];
  createdAt: string;
  id: string;
  // Credit of the contract: received and not yet allocated to any expected rent.
  unallocatedAmount: number;
  updatedAt: string;
}

export interface RentSummary {
  allocatedAmount: number;
  creditAmount: number;
  expectedAmount: number;
  // What remains of every expected rent, late or not.
  outstandingAmount: number;
  overdueAmount: number;
  receivedAmount: number;
  reducedAmount: number;
}

export interface RentContract extends DatePeriod {
  id: string;
  property: ContractParty;
  rentAmount: number | null;
  rentFrequency: RentFrequency | null;
  room: ContractParty | null;
  signers: ContractParty[];
  status: ContractStatus;
}

// Keys are declared in the order the values are listed and offered.
export const DepositMovementKindEnum = {
  RECEIVED: 'received',
  RETURNED: 'returned',
  DEDUCTED: 'deducted',
} as const;

export type DepositMovementKind =
  (typeof DepositMovementKindEnum)[keyof typeof DepositMovementKindEnum];

export const DEPOSIT_MOVEMENT_KINDS: readonly DepositMovementKind[] =
  Object.values(DepositMovementKindEnum);

export interface DepositMovementFields {
  amount: number;
  date: string;
  // Required for a deduction.
  explanation: string | null;
  kind: DepositMovementKind;
}

export interface DepositMovement extends DepositMovementFields {
  createdAt: string;
  id: string;
  updatedAt: string;
}

/**
 * A tracking balance: money recorded as received less what was recorded as
 * returned and deducted. It can be negative. It does not say that anyone holds
 * the money or that a deduction is legally valid.
 */
export interface DepositLedger {
  // The deposit agreed in the contract, for comparison only.
  agreedAmount: number | null;
  balance: number;
  deductedAmount: number;
  movements: DepositMovement[];
  receivedAmount: number;
  returnedAmount: number;
}

export interface DepositBalanceDetails {
  currentBalance: number;
  // The negative balance the change would leave. Send it back as confirmedBalance to accept it.
  resultingBalance: number;
}

// Keys are declared in the order the values are listed and offered.
export const RentChangeStatusEnum = {
  PROPOSED: 'proposed',
  APPLIED: 'applied',
  CANCELLED: 'cancelled',
} as const;

export type RentChangeStatus = (typeof RentChangeStatusEnum)[keyof typeof RentChangeStatusEnum];

export const RENT_CHANGE_STATUSES: readonly RentChangeStatus[] =
  Object.values(RentChangeStatusEnum);

export interface RentChangeFields {
  // The first day the new amount applies to.
  effectiveDate: string;
  newAmount: number;
  note: string | null;
  // The day the landlord says the notice was sent. Nothing is sent or checked.
  noticeSentDate: string | null;
}

export interface RentChange extends RentChangeFields {
  appliedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  id: string;
  // The ongoing rent the change replaced, known once it is applied.
  previousAmount: number | null;
  status: RentChangeStatus;
  updatedAt: string;
}

// Keys are declared in the order the values are listed and offered.
export const RentChangeSkipReasonEnum = {
  HAS_ACTIVITY: 'has_activity',
  DIFFERENT_AMOUNT: 'different_amount',
} as const;

export type RentChangeSkipReason =
  (typeof RentChangeSkipReasonEnum)[keyof typeof RentChangeSkipReasonEnum];

export const RENT_CHANGE_SKIP_REASONS: readonly RentChangeSkipReason[] =
  Object.values(RentChangeSkipReasonEnum);

export interface RentChangeUpdate {
  amount: number;
  expectedRentId: string;
  newAmount: number;
  periodEnd: string;
  periodStart: string;
}

export interface RentChangeSkip {
  amount: number;
  expectedRentId: string;
  periodEnd: string;
  periodStart: string;
  reason: RentChangeSkipReason;
}

export interface RentChangePreview {
  // The ongoing rent before the change, or null when none is known.
  previousAmount: number | null;
  // Entries left as they are, for the landlord to review.
  skipped: RentChangeSkip[];
  // Entries whose amount would change.
  updates: RentChangeUpdate[];
}

export interface RentChangePreviewResponse {
  data: RentChangePreview;
}

export interface DeletedRentPeriod extends DatePeriod {
  expectedRentId: string;
}

export const WEEKDAY_MINIMUM = 1;

// Monday is 1 and Sunday is 7.
export const WEEKDAY_MAXIMUM = 7;

export const DUE_DAY_MINIMUM = 1;

export const DUE_DAY_MAXIMUM = 31;

export const FIRST_DUE_MONTH = 1;

const MONTHS_PER_QUARTER = 3;

const MONTHS_PER_HALF_YEAR = 6;

// Calendar months covered by one period of each month-based frequency.
export const RENT_PERIOD_MONTHS: Record<Exclude<RentFrequency, 'weekly'>, number> = {
  monthly: 1,
  quarterly: MONTHS_PER_QUARTER,
  semiannual: MONTHS_PER_HALF_YEAR,
  yearly: MONTHS_PER_YEAR,
};

export const SCHEDULE_ENTRIES_MAXIMUM = 600;

/** Idempotency keys are opaque tokens. */
export const IDEMPOTENCY_KEY_PATTERN = TOKEN_PATTERN;

export interface RentScheduleFields {
  amount: number;
  // Whether the entries of a renewal are generated when the renewal is confirmed.
  automatic: boolean;
  // Day of the month, for every frequency except weekly. A month without it uses its last day.
  dueDay: number | null;
  // Month of the calendar period in which the rent is due, counted from 1.
  dueMonth: number;
  // Day of the week, Monday being 1, for the weekly frequency only.
  dueWeekday: number | null;
  frequency: RentFrequency;
}

export interface RentSchedule extends RentScheduleFields {
  updatedAt: string;
}

export interface RentScheduleRequest extends RentScheduleFields {
  // The separately agreed amount of a partial first or last period; null keeps the full amount.
  firstPeriodAmount: number | null;
  lastPeriodAmount: number | null;
}

export interface ScheduledRent {
  amount: number;
  dueDate: string;
  // Whether the contract covers only part of the calendar period.
  isPartial: boolean;
  periodEnd: string;
  periodStart: string;
}

// Keys are declared in the order the values are listed and offered.
export const RentSkipReasonEnum = {
  EXISTING: 'existing',
  OVERLAPPING: 'overlapping',
  DELETED: 'deleted',
  SUPPRESSED: 'suppressed',
} as const;

export type RentSkipReason = (typeof RentSkipReasonEnum)[keyof typeof RentSkipReasonEnum];

export const RENT_SKIP_REASONS: readonly RentSkipReason[] = Object.values(RentSkipReasonEnum);

export interface SkippedRentPeriod {
  // The entry that holds the period; null for a suppressed period.
  expectedRentId: string | null;
  periodEnd: string;
  periodStart: string;
  reason: RentSkipReason;
}

export interface RentGeneration {
  entries: ScheduledRent[];
  skipped: SkippedRentPeriod[];
}

export interface RentGenerationPreviewResponse {
  data: RentGeneration;
}

export interface RentGenerationResponse {
  data: { generation: RentGeneration; ledger: RentLedger };
}

export interface RentLedger {
  contract: RentContract;
  currency: typeof CURRENCY;
  // Periods of deleted entries that can still be restored. A new entry for them is refused.
  deletedPeriods: DeletedRentPeriod[];
  // Deposit money, tracked apart from rent.
  deposit: DepositLedger;
  expectedRents: ExpectedRent[];
  receipts: RentReceipt[];
  // Proposed, applied, and cancelled changes of the rent amount, by effective date.
  rentChanges: RentChange[];
  // The schedule last used to generate expected rent, or null when none was used.
  schedule: RentSchedule | null;
  summary: RentSummary;
  // Periods of purged entries. A new entry for them is refused until the period is re-enabled.
  suppressedPeriods: DatePeriod[];
}

export interface RentLedgerResponse {
  data: RentLedger;
}

export interface RentOverviewEntry {
  contract: RentContract;
  summary: RentSummary;
}

export interface RentOverviewResponse {
  data: RentOverviewEntry[];
  page: Page;
}

export interface RentHistoryEntry {
  action: RentHistoryAction;
  actorUserId: string | null;
  amountAfter: number | null;
  amountBefore: number | null;
  dateAfter: string | null;
  dateBefore: string | null;
  id: string;
  occurredAt: string;
  // For an allocation, the expected rent it settles; for a reduction, the expected rent it reduces.
  relatedId: string | null;
  subjectId: string;
  subjectType: RentHistorySubject;
}

export interface RentHistoryResponse {
  data: RentHistoryEntry[];
  page: Page;
}

export interface AllocationSuggestionResponse {
  data: AllocationRequest[];
}

// Keys are declared in the order the values are listed and offered.
export const DocumentRecordTypeEnum = {
  CONTRACT: 'contract',
  EXPENSE: 'expense',
  MAINTENANCE: 'maintenance',
  PROPERTY: 'property',
  TENANT: 'tenant',
} as const;

export type DocumentRecordType =
  (typeof DocumentRecordTypeEnum)[keyof typeof DocumentRecordTypeEnum];

export const DOCUMENT_RECORD_TYPES: readonly DocumentRecordType[] =
  Object.values(DocumentRecordTypeEnum);

// Keys are declared in the order the values are listed and offered.
export const DocumentMediaTypeEnum = {
  PDF: MediaTypeEnum.PDF,
  JPEG: MediaTypeEnum.JPEG,
  PNG: MediaTypeEnum.PNG,
} as const;

export type DocumentMediaType = (typeof DocumentMediaTypeEnum)[keyof typeof DocumentMediaTypeEnum];

export const DOCUMENT_MEDIA_TYPES: readonly DocumentMediaType[] =
  Object.values(DocumentMediaTypeEnum);

// The letters of a contract that are kept as documents.
export const DocumentLetterTypeEnum = {
  // Announced that the contract does not renew.
  NON_RENEWAL: 'non_renewal',
  // Announced one rent change.
  RENT_CHANGE: 'rent_change',
} as const;

export type DocumentLetterType =
  (typeof DocumentLetterTypeEnum)[keyof typeof DocumentLetterTypeEnum];

export const DOCUMENT_LETTER_TYPES: readonly DocumentLetterType[] =
  Object.values(DocumentLetterTypeEnum);

export const DOCUMENT_MAXIMUM_BYTES = 20_971_520;

export const DOCUMENT_NAME_MAXIMUM_LENGTH = 200;

export interface DocumentFile {
  createdAt: string;
  id: string;
  // The letter of its contract that the document is, if any.
  letterType: DocumentLetterType | null;
  mediaType: DocumentMediaType;
  name: string;
  recordId: string;
  recordType: DocumentRecordType;
  // The rent change that the letter announced; null for any other document.
  rentChangeId: string | null;
  sizeBytes: number;
  updatedAt: string;
  uploadedByUserId: string;
}

export interface DocumentRequest {
  name?: string;
  recordId?: string;
  recordType?: DocumentRecordType;
}

export interface DocumentResponse {
  data: DocumentFile;
}

export interface DocumentListResponse {
  data: DocumentFile[];
  page: Page;
}

export interface DocumentStatus {
  // Active documents; files of deleted documents still count toward usedBytes until purged.
  documentCount: number;
  uploadsAvailable: boolean;
  usedBytes: number;
}

export interface DocumentStatusResponse {
  data: DocumentStatus;
}

// Keys are declared in the order the values are listed and offered.
export const ExpenseCategoryEnum = {
  MAINTENANCE: 'maintenance',
  UTILITIES: 'utilities',
  INSURANCE: 'insurance',
  CONDOMINIUM: 'condominium',
  TAXES: 'taxes',
  OTHER: 'other',
} as const;

export type ExpenseCategory = (typeof ExpenseCategoryEnum)[keyof typeof ExpenseCategoryEnum];

export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = Object.values(ExpenseCategoryEnum);

// Amounts are whole cents.
export const EXPENSE_AMOUNT_MAXIMUM = 100_000_000;

export const EXPENSE_DESCRIPTION_MAXIMUM_LENGTH = 500;

export interface ExpenseFields {
  amount: number;
  category: ExpenseCategory;
  description: string | null;
  // The date the landlord gives the expense. It is not a payment date.
  expenseDate: string;
}

export interface Expense extends ExpenseFields {
  createdAt: string;
  currency: typeof CURRENCY;
  id: string;
  propertyId: string;
  updatedAt: string;
}

export type ExpenseRequest = Partial<ExpenseFields> & {
  currency?: typeof CURRENCY;
};

export interface ExpenseTotals {
  amount: number;
  byCategory: Record<ExpenseCategory, number>;
  count: number;
}

export interface ExpenseResponse {
  data: Expense;
}

export interface ExpenseListResponse {
  data: Expense[];
  page: Page;
  // Of every expense that matches the filters.
  totals: ExpenseTotals;
}

// Keys are declared in the order the values are listed and offered.
export const MaintenanceStatusEnum = {
  OPEN: 'open',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
} as const;

export type MaintenanceStatus = (typeof MaintenanceStatusEnum)[keyof typeof MaintenanceStatusEnum];

export const MAINTENANCE_STATUSES: readonly MaintenanceStatus[] =
  Object.values(MaintenanceStatusEnum);

export const MAINTENANCE_TITLE_MAXIMUM_LENGTH = 120;

export const MAINTENANCE_DESCRIPTION_MAXIMUM_LENGTH = 2000;

// An estimate is whole cents, with the same limit as an expense.
export const MAINTENANCE_ESTIMATE_MAXIMUM = EXPENSE_AMOUNT_MAXIMUM;

export interface MaintenanceFields {
  description: string | null;
  // What the work is expected to cost. It is not an expense, and no total counts it.
  estimatedAmount: number | null;
  // The date the work is planned for; never before the reported date.
  plannedDate: string | null;
  // The date the landlord gives the request. It is not the day it was entered.
  reportedDate: string;
  title: string;
}

export interface MaintenanceState {
  // Set exactly while the status is completed; never before the reported date.
  completedDate: string | null;
  status: MaintenanceStatus;
}

export interface Maintenance extends MaintenanceFields, MaintenanceState {
  // The sum of the linked expenses; null when the member cannot read expenses.
  actualAmount: number | null;
  createdAt: string;
  currency: typeof CURRENCY;
  // The expenses linked as actual costs; null when the member cannot read expenses.
  expenses: Expense[] | null;
  id: string;
  propertyId: string;
  updatedAt: string;
}

export type MaintenanceRequest = Partial<MaintenanceFields & MaintenanceState> & {
  currency?: typeof CURRENCY;
};

export interface MaintenanceResponse {
  data: Maintenance;
}

export interface MaintenanceListResponse {
  data: Maintenance[];
  page: Page;
}

// Keys are declared in the order the values are listed and offered.
export const NotificationKindEnum = {
  OVERDUE_RENT: 'overdue_rent',
  RENEWAL_REMINDER: 'renewal_reminder',
} as const;

export type NotificationKind = (typeof NotificationKindEnum)[keyof typeof NotificationKindEnum];

export const NOTIFICATION_KINDS: readonly NotificationKind[] = Object.values(NotificationKindEnum);

/**
 * An alert for the current member. Alerts follow from the records as they are
 * now: one disappears when it no longer applies or when the member can no
 * longer read its record. Names are null when the member cannot read properties.
 */
export interface Notification {
  area: Area;
  contractId: string;
  currency: typeof CURRENCY;
  // The day the alert applies from: the first overdue day, or the day of the reminder.
  date: string;
  // Days before the notice deadline; null unless the kind is renewal_reminder.
  daysBefore: number | null;
  // Null unless the kind is overdue_rent.
  dueDate: string | null;
  expectedRentId: string | null;
  id: string;
  kind: NotificationKind;
  // Null unless the kind is renewal_reminder.
  noticeDeadline: string | null;
  property: ContractParty;
  readAt: string | null;
  // What is still owed, in cents; null unless the kind is overdue_rent.
  remainingAmount: number | null;
  room: ContractParty | null;
}

export interface NotificationListResponse {
  data: Notification[];
  page: Page;
  unreadCount: number;
}

export interface NotificationResponse {
  data: Notification;
}

export interface NotificationUpdateRequest {
  read: boolean;
}

// Keys are declared in the order the values are listed and offered.
export const CalendarEventKindEnum = {
  RENT_DUE: 'rent_due',
  NOTICE_REMINDER: 'notice_reminder',
  NOTICE_DEADLINE: 'notice_deadline',
  CONTRACT_START: 'contract_start',
  CONTRACT_END: 'contract_end',
  MAINTENANCE_PLANNED: 'maintenance_planned',
} as const;

export type CalendarEventKind = (typeof CalendarEventKindEnum)[keyof typeof CalendarEventKindEnum];

export const CALENDAR_EVENT_KINDS: readonly CalendarEventKind[] =
  Object.values(CalendarEventKindEnum);

// The longest range one calendar request can cover, both ends included.
export const CALENDAR_RANGE_MAXIMUM_DAYS = 366;

// One dated event. Fields that do not belong to its kind are null.
export interface CalendarEvent {
  // What is still owed, in cents; null unless the kind is rent_due.
  amount: number | null;
  area: Area;
  contractId: string | null;
  currency: typeof CURRENCY;
  date: string;
  // Days before the notice deadline; null unless the kind is notice_reminder.
  daysBefore: number | null;
  expectedRentId: string | null;
  id: string;
  kind: CalendarEventKind;
  maintenanceId: string | null;
  property: ContractParty;
  rentStatus: RentStatus | null;
  room: ContractParty | null;
  // The title of the maintenance record; null unless the kind is maintenance_planned.
  title: string | null;
}

export interface CalendarResponse {
  data: CalendarEvent[];
  from: string;
  to: string;
}

// Reports cover one calendar year; these are the years a request may name.
export const REPORT_YEAR_MINIMUM = 2000;

export const REPORT_YEAR_MAXIMUM = 2100;

// Rent of one month or of the year, in cents. Net rent due is the original rent less its agreed reductions, not what is still unpaid.
export interface RentFigures {
  netRentDue: number;
  originalRent: number;
  // Every receipt received in the month, allocated or not, counted once.
  received: number;
  reductions: number;
}

export interface RentMonthFigures extends RentFigures {
  // The month as YYYY-MM.
  month: string;
}

// Days of a signed contract that no recorded, deleted, or suppressed rent entry covers.
export interface RentGap extends DatePeriod {
  contractId: string;
  property: ContractParty;
  room: ContractParty | null;
}

// Rent that is overdue today, whatever the year of the report.
export interface OverdueRentEntry {
  contractId: string;
  dueDate: string;
  expectedRentId: string;
  property: ContractParty;
  remainingAmount: number;
  room: ContractParty | null;
}

export interface PaymentReport {
  currency: typeof CURRENCY;
  gaps: RentGap[];
  months: RentMonthFigures[];
  overdue: OverdueRentEntry[];
  overdueTotal: number;
  totals: RentFigures;
  year: number;
}

export interface ExpenseMonthTotal {
  month: string;
  total: number;
}

export interface ExpenseCategoryTotal {
  category: ExpenseCategory;
  total: number;
}

export interface ExpenseReport {
  categories: ExpenseCategoryTotal[];
  currency: typeof CURRENCY;
  months: ExpenseMonthTotal[];
  total: number;
  year: number;
}

// One property in the portfolio report; contracts count only signed ones.
export interface PortfolioReportProperty {
  // Contracts running today.
  activeContracts: number;
  archived: boolean;
  contractsEnding: number;
  contractsStarting: number;
  id: string;
  name: string;
  roomCount: number;
}

export interface PortfolioReport {
  properties: PortfolioReportProperty[];
  year: number;
}

export interface PaymentReportResponse {
  data: PaymentReport;
}

export interface ExpenseReportResponse {
  data: ExpenseReport;
}

export interface PortfolioReportResponse {
  data: PortfolioReport;
}

// How many days of rent the dashboard forecasts, today included.
export const DASHBOARD_FORECAST_DAYS = 90;

// How many days of contract and maintenance dates the dashboard shows, today included.
export const DASHBOARD_DATE_DAYS = 30;

// How many of the latest activity entries the dashboard shows.
export const DASHBOARD_RECENT_ACTIVITY = 5;

// A rented space: the whole property, or one room of it.
export interface DashboardPlace {
  contractId: string;
  property: ContractParty;
  room: ContractParty | null;
}

// Rent expected in the forecast window: recorded rent still owed, or an estimate from a signed schedule.
export interface ForecastEntry extends DashboardPlace {
  amount: number;
  dueDate: string;
  estimated: boolean;
}

// The next days' rent, labelled as a prediction. Nothing in it is stored.
export interface RentForecast {
  entries: ForecastEntry[];
  estimatedTotal: number;
  // The first day of the window: today.
  from: string;
  // Deleted or suppressed rent lies in the window and is left out.
  incomplete: boolean;
  recordedTotal: number;
  // The last day of the window.
  to: string;
  total: number;
  // Signed contracts in the window with neither a rent schedule nor recorded rent.
  unscheduled: DashboardPlace[];
}

// What is rented today in one active property.
export interface DashboardProperty {
  activeContracts: number;
  id: string;
  name: string;
  // Running contracts whose renewal is still undecided.
  renewalsPending: number;
  roomCount: number;
  roomsRented: number;
  wholeRented: boolean;
}

export interface DashboardMaintenance {
  id: string;
  plannedDate: string | null;
  property: ContractParty;
  reportedDate: string;
  status: MaintenanceStatus;
  title: string;
}

// Each section is null when the member cannot read the areas it comes from.
export interface Dashboard {
  activity: ActivityEntry[] | null;
  currency: typeof CURRENCY;
  // Contract and maintenance dates of the next days; rent is in the forecast.
  dates: CalendarEvent[] | null;
  forecast: RentForecast | null;
  // Open and in-progress work, planned work first.
  maintenance: DashboardMaintenance[] | null;
  overdue: OverdueRentEntry[] | null;
  overdueTotal: number | null;
  properties: DashboardProperty[] | null;
  today: string;
}

export interface DashboardResponse {
  data: Dashboard;
}
