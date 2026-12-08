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

export type AccessLevel = 'editor' | 'no_access' | 'viewer';

export type Area =
  | 'activity'
  | 'contracts'
  | 'documents'
  | 'expenses'
  | 'maintenance'
  | 'notifications'
  | 'payments'
  | 'properties'
  | 'tenants';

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
