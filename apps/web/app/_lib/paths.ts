import { EmailLinkPathEnum } from '@rent-hub/contracts';

// Every page of the website. The pages that emails link to are defined with the API contract.
export const PagePathEnum = {
  ACCEPT_INVITATION: EmailLinkPathEnum.ACCEPT_INVITATION,
  ACCOUNT_SETTINGS: '/settings/account',
  ACTIVITY: '/activity',
  ARCHIVED_PROPERTIES: '/properties/archived',
  CALENDAR: '/calendar',
  CONTRACTS: '/contracts',
  DASHBOARD: '/dashboard',
  DELETED_ITEMS: '/deleted-items',
  DOCUMENTS: '/documents',
  EDIT_CONTRACT: '/contracts/edit',
  EDIT_DOCUMENT: '/documents/edit',
  EDIT_EXPENSE: '/expenses/edit',
  EDIT_MAINTENANCE: '/maintenance/edit',
  EDIT_PROPERTY: '/properties/edit',
  EDIT_TENANT: '/properties/tenant',
  EXPENSES: '/expenses',
  FORGOT_PASSWORD: '/forgot-password',
  MAINTENANCE: '/maintenance',
  MEMBERS_SETTINGS: '/settings/members',
  NEW_CONTRACT: '/contracts/new',
  NEW_DOCUMENT: '/documents/new',
  NEW_EXPENSE: '/expenses/new',
  NEW_MAINTENANCE: '/maintenance/new',
  NEW_PROPERTY: '/properties/new',
  NOTIFICATIONS: '/notifications',
  PAST_CONTRACTS: '/contracts/past',
  PAYMENTS: '/payments',
  PROPERTIES: '/properties',
  REGISTER: '/register',
  REPORTS: '/reports',
  RESET_PASSWORD: EmailLinkPathEnum.RESET_PASSWORD,
  SECURITY_SETTINGS: '/settings/security',
  SETTINGS: '/settings',
  SIGN_IN: '/sign-in',
  VERIFY_EMAIL: EmailLinkPathEnum.VERIFY_EMAIL,
  VIEW_CONTRACT: '/contracts/view',
  VIEW_MAINTENANCE: '/maintenance/view',
  VIEW_PROPERTY: '/properties/view',
  VIEW_RENT: '/payments/view',
} as const;

export type PagePath = (typeof PagePathEnum)[keyof typeof PagePathEnum];

// Parameters of a page address, after the question mark.
export const PageParameterEnum = {
  ID: 'id',
  LETTER_TYPE: 'letterType',
  PROPERTY: 'property',
  RECORD_ID: 'recordId',
  RECORD_TYPE: 'recordType',
  RENT_CHANGE_ID: 'rentChangeId',
} as const;

// Fragment added to the sign-in address after a password change ended the session.
export const PASSWORD_CHANGED_HASH = '#password-changed';
