'use client';

import {
  EMAIL_MAXIMUM_LENGTH,
  NIF_LENGTH,
  PHONE_MAXIMUM_LENGTH,
  TENANT_NAME_MAXIMUM_LENGTH,
  isEmailAddress,
  isNif,
  isPhone,
} from '@rent-hub/contracts';
import type { TenantFields } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

import { TextField } from './portfolio-shared';

export type TenantField = keyof TenantFields;

export type TenantDraft = Record<TenantField, string>;

export type TenantProblems = Partial<Record<TenantField, string>>;

export const EMPTY_TENANT: TenantDraft = {
  email: '',
  name: '',
  nif: '',
  phone: '',
};

export function isTenantField(value: string): value is TenantField {
  return Object.hasOwn(EMPTY_TENANT, value);
}

export function toTenantDraft(tenant: TenantFields): TenantDraft {
  return {
    email: tenant.email ?? '',
    name: tenant.name,
    nif: tenant.nif ?? '',
    phone: tenant.phone ?? '',
  };
}

export function checkTenant(draft: TenantDraft): TenantProblems {
  const problems: TenantProblems = {};

  const email = draft.email.trim();

  const phone = draft.phone.trim();

  const nif = draft.nif.trim();

  if (draft.name.trim().length === 0) {
    problems.name = MESSAGES.portfolioRequired;
  }

  if (email.length > 0 && !isEmailAddress(email)) {
    problems.email = MESSAGES.portfolioInvalidEmail;
  }

  if (phone.length > 0 && !isPhone(phone)) {
    problems.phone = MESSAGES.portfolioInvalidPhone;
  }

  if (nif.length > 0 && !isNif(nif)) {
    problems.nif = MESSAGES.portfolioInvalidNif;
  }

  return problems;
}

function optional(value: string): string | null {
  const trimmed = value.trim();

  return trimmed.length > 0 ? trimmed : null;
}

export function toTenantFields(draft: TenantDraft): TenantFields {
  return {
    email: optional(draft.email),
    name: draft.name.trim(),
    nif: optional(draft.nif),
    phone: optional(draft.phone),
  };
}

export function serverTenantProblems(
  fields: readonly string[],
): TenantProblems {
  return Object.fromEntries(
    fields
      .filter(isTenantField)
      .map((field) => [field, MESSAGES.portfolioInvalidValue]),
  );
}

export function TenantInputs({
  draft,
  onChange,
  problems,
}: {
  draft: TenantDraft;
  onChange: (draft: TenantDraft) => void;
  problems: TenantProblems;
}): ReactNode {
  const set = (field: TenantField) => (value: string) => {
    onChange({ ...draft, [field]: value });
  };

  return (
    <>
      <TextField
        autoComplete="off"
        error={problems.name}
        label={MESSAGES.portfolioTenantNameLabel}
        maxLength={TENANT_NAME_MAXIMUM_LENGTH}
        onChange={set('name')}
        value={draft.name}
      />
      <TextField
        error={problems.email}
        inputMode="email"
        label={MESSAGES.portfolioEmailLabel}
        maxLength={EMAIL_MAXIMUM_LENGTH}
        onChange={set('email')}
        value={draft.email}
      />
      <TextField
        error={problems.phone}
        inputMode="tel"
        label={MESSAGES.portfolioPhoneLabel}
        maxLength={PHONE_MAXIMUM_LENGTH}
        onChange={set('phone')}
        value={draft.phone}
      />
      <TextField
        error={problems.nif}
        inputMode="numeric"
        label={MESSAGES.portfolioNifLabel}
        maxLength={NIF_LENGTH}
        onChange={set('nif')}
        value={draft.nif}
      />
    </>
  );
}
