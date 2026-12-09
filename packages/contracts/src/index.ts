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

export const CONTRACT_STATUSES = [
  'draft',
  'signed',
  'ended',
  'ended_early',
  'cancelled',
] as const;

export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

export const PET_ANSWERS = ['yes', 'no', 'unknown'] as const;

export type PetAnswer = (typeof PET_ANSWERS)[number];

export const RENT_FREQUENCIES = [
  'weekly',
  'monthly',
  'quarterly',
  'semiannual',
  'yearly',
] as const;

export type RentFrequency = (typeof RENT_FREQUENCIES)[number];

export const RENEWAL_STATES = [
  'none',
  'upcoming',
  'non_renewal_recorded',
] as const;

export type RenewalState = (typeof RENEWAL_STATES)[number];

export const CONTRACT_CURRENCY = 'EUR';

export const OCCUPANTS_MAXIMUM = 99;

export const CONTRACT_AMOUNT_MAXIMUM = 100_000_000;

export const RENEWAL_MONTHS_MAXIMUM = 120;

export const CONTRACT_SIGNERS_MAXIMUM = 20;

// Dates are calendar days as YYYY-MM-DD, and both ends of a period are inclusive. Amounts are euro cents.
export interface ContractFields {
  children: number | null;
  depositAmount: number | null;
  endDate: string;
  noticeDeadline: string | null;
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

export interface ContractRenewal {
  nonRenewal: NonRenewal | null;
  proposed: DatePeriod | null;
  state: RenewalState;
}

export interface Contract extends Omit<
  ContractFields,
  'propertyId' | 'roomId' | 'tenantIds'
> {
  cancelledAt: string | null;
  createdAt: string;
  currency: typeof CONTRACT_CURRENCY;
  // The scheduled end: the signed end date, or the end of the last confirmed renewal.
  currentEndDate: string;
  earlyEndDate: string | null;
  // The day the space is occupied until: the early end when recorded, otherwise the scheduled end.
  effectiveEndDate: string;
  id: string;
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
export const RENT_STATUSES = ['open', 'partial', 'overdue', 'settled'] as const;

export type RentStatus = (typeof RENT_STATUSES)[number];

export const PAYMENT_METHODS = [
  'bank_transfer',
  'cash',
  'mb_way',
  'cheque',
  'direct_debit',
  'other',
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const RENT_HISTORY_SUBJECTS = [
  'expected_rent',
  'rent_receipt',
  'rent_reduction',
  'rent_allocation',
  'deposit_movement',
] as const;

export type RentHistorySubject = (typeof RENT_HISTORY_SUBJECTS)[number];

export const RENT_HISTORY_ACTIONS = ['added', 'changed', 'removed'] as const;

export type RentHistoryAction = (typeof RENT_HISTORY_ACTIONS)[number];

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

export const DEPOSIT_MOVEMENT_KINDS = [
  'received',
  'returned',
  'deducted',
] as const;

export type DepositMovementKind = (typeof DEPOSIT_MOVEMENT_KINDS)[number];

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

export const RENT_CHANGE_STATUSES = [
  'proposed',
  'applied',
  'cancelled',
] as const;

export type RentChangeStatus = (typeof RENT_CHANGE_STATUSES)[number];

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

export const RENT_CHANGE_SKIP_REASONS = [
  'has_activity',
  'different_amount',
] as const;

export type RentChangeSkipReason = (typeof RENT_CHANGE_SKIP_REASONS)[number];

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

const MONTHS_PER_YEAR = 12;

// Calendar months covered by one period of each month-based frequency.
export const RENT_PERIOD_MONTHS: Record<
  Exclude<RentFrequency, 'weekly'>,
  number
> = {
  monthly: 1,
  quarterly: MONTHS_PER_QUARTER,
  semiannual: MONTHS_PER_HALF_YEAR,
  yearly: MONTHS_PER_YEAR,
};

export const SCHEDULE_ENTRIES_MAXIMUM = 600;

export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';

export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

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

export const RENT_SKIP_REASONS = [
  'existing',
  'overlapping',
  'deleted',
  'suppressed',
] as const;

export type RentSkipReason = (typeof RENT_SKIP_REASONS)[number];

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
  currency: typeof CONTRACT_CURRENCY;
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

export const DOCUMENT_RECORD_TYPES = [
  'contract',
  'expense',
  'maintenance',
  'property',
  'tenant',
] as const;

export type DocumentRecordType = (typeof DOCUMENT_RECORD_TYPES)[number];

export const DOCUMENT_MEDIA_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
] as const;

export type DocumentMediaType = (typeof DOCUMENT_MEDIA_TYPES)[number];

export const DOCUMENT_MAXIMUM_BYTES = 20_971_520;

export const DOCUMENT_NAME_MAXIMUM_LENGTH = 200;

// Carries the file name of an upload, percent-encoded as UTF-8.
export const DOCUMENT_NAME_HEADER = 'x-document-name';

export interface DocumentFile {
  createdAt: string;
  id: string;
  mediaType: DocumentMediaType;
  name: string;
  recordId: string;
  recordType: DocumentRecordType;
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

export const EXPENSE_CATEGORIES = [
  'maintenance',
  'utilities',
  'insurance',
  'condominium',
  'taxes',
  'other',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CURRENCY = 'EUR';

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
  currency: typeof EXPENSE_CURRENCY;
  id: string;
  propertyId: string;
  updatedAt: string;
}

export type ExpenseRequest = Partial<ExpenseFields> & {
  currency?: typeof EXPENSE_CURRENCY;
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

export const MAINTENANCE_STATUSES = [
  'open',
  'in_progress',
  'completed',
  'cancelled',
] as const;

export type MaintenanceStatus = (typeof MAINTENANCE_STATUSES)[number];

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
  currency: typeof EXPENSE_CURRENCY;
  // The expenses linked as actual costs; null when the member cannot read expenses.
  expenses: Expense[] | null;
  id: string;
  propertyId: string;
  updatedAt: string;
}

export type MaintenanceRequest = Partial<
  MaintenanceFields & MaintenanceState
> & {
  currency?: typeof EXPENSE_CURRENCY;
};

export interface MaintenanceResponse {
  data: Maintenance;
}

export interface MaintenanceListResponse {
  data: Maintenance[];
  page: Page;
}
