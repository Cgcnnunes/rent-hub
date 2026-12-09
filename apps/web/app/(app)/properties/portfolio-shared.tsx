'use client';

import type { PropertyType } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useSearchParams } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { ErrorCodeEnum } from '@rent-hub/contracts';

import type { ApiFailure, ApiResult } from '../../_lib/api';
import { failureMessage } from '../../_lib/messages';

export const PROPERTIES_PATH = '/properties';

export const ARCHIVED_PROPERTIES_PATH = '/properties/archived';

export const NEW_PROPERTY_PATH = '/properties/new';

const VIEW_PROPERTY_PATH = '/properties/view';

const EDIT_PROPERTY_PATH = '/properties/edit';

const EDIT_TENANT_PATH = '/properties/tenant';

const RECORD_PARAMETER = 'id';

const PROPERTY_PARAMETER = 'property';

const IDENTIFIER_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const MULTILINE_ROWS = 4;

export const EDITOR_LEVEL = 'editor';

export const NO_ACCESS_LEVEL = 'no_access';

export const TYPE_LABELS: Record<PropertyType, string> = {
  apartment: MESSAGES.portfolioTypeApartment,
  commercial: MESSAGES.portfolioTypeCommercial,
  garage: MESSAGES.portfolioTypeGarage,
  house: MESSAGES.portfolioTypeHouse,
  land: MESSAGES.portfolioTypeLand,
  other: MESSAGES.portfolioTypeOther,
};

const FAILURE_MESSAGES: Record<string, string> = {
  [ErrorCodeEnum.ACTIVE_COMMITMENTS]: MESSAGES.portfolioErrorCommitments,
  [ErrorCodeEnum.ARCHIVED]: MESSAGES.portfolioErrorArchived,
  [ErrorCodeEnum.DOCUMENTS_ATTACHED]: MESSAGES.portfolioErrorDocuments,
  [ErrorCodeEnum.FORBIDDEN]: MESSAGES.portfolioErrorForbidden,
  [ErrorCodeEnum.NOT_FOUND]: MESSAGES.portfolioErrorNotFound,
  [ErrorCodeEnum.RETAINED_HISTORY]: MESSAGES.portfolioErrorHistory,
  [ErrorCodeEnum.ROOM_NAME_TAKEN]: MESSAGES.portfolioErrorRoomName,
  [ErrorCodeEnum.VALIDATION_FAILED]: MESSAGES.portfolioFieldsInvalid,
};

export function portfolioFailure(failure: ApiFailure): string {
  return FAILURE_MESSAGES[failure.code] ?? failureMessage(failure);
}

export function viewPropertyPath(propertyId: string): string {
  return `${VIEW_PROPERTY_PATH}?${RECORD_PARAMETER}=${propertyId}`;
}

export function editPropertyPath(propertyId: string): string {
  return `${EDIT_PROPERTY_PATH}?${RECORD_PARAMETER}=${propertyId}`;
}

export function editTenantPath(tenantId: string, propertyId: string): string {
  return `${EDIT_TENANT_PATH}?${RECORD_PARAMETER}=${tenantId}&${PROPERTY_PARAMETER}=${propertyId}`;
}

function identifier(value: string | null): string | null {
  return value !== null && IDENTIFIER_PATTERN.test(value) ? value : null;
}

export function useRecordId(): string | null {
  return identifier(useSearchParams().get(RECORD_PARAMETER));
}

export function usePropertyId(): string | null {
  return identifier(useSearchParams().get(PROPERTY_PARAMETER));
}

export type Load<Data> =
  | { data: Data; status: 'ready' }
  | { failure: ApiFailure; status: 'failed' }
  | { status: 'loading' };

export interface Loaded<Data> {
  retry(): void;
  setData(data: Data): void;
  state: Load<Data>;
}

// Loads once for each key and again after retry(); a late answer for an old key is ignored.
export function useLoad<Data>(
  key: string,
  load: () => Promise<ApiResult<Data>>,
): Loaded<Data> {
  const [state, setState] = useState<Load<Data>>({ status: 'loading' });

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;

    void load().then((result) => {
      if (!current) return;

      setState(
        result.ok
          ? { data: result.data, status: 'ready' }
          : { failure: result, status: 'failed' },
      );
    });

    return () => {
      current = false;
    };
    // The key names everything the loader reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  return {
    retry() {
      setState({ status: 'loading' });

      setAttempt((previous) => previous + 1);
    },
    setData(data) {
      setState({ data, status: 'ready' });
    },
    state,
  };
}

export function LoadFailure({
  failure,
  onRetry,
}: {
  failure: ApiFailure;
  onRetry: () => void;
}): ReactNode {
  return (
    <>
      <p className="notice notice--danger" role="alert">
        {portfolioFailure(failure)}
      </p>
      <div className="form__actions">
        <button className="button" onClick={onRetry} type="button">
          {MESSAGES.retry}
        </button>
      </div>
    </>
  );
}

export function TextField({
  autoComplete = 'off',
  error,
  help,
  inputMode,
  label,
  maxLength,
  multiline = false,
  onChange,
  value,
}: {
  autoComplete?: string;
  error?: string | null;
  help?: string;
  inputMode?: 'decimal' | 'email' | 'numeric' | 'tel' | 'text';
  label: string;
  maxLength?: number;
  multiline?: boolean;
  onChange: (value: string) => void;
  value: string;
}): ReactNode {
  const id = useId();

  const helpId = useId();

  const errorId = useId();

  const describedBy =
    [help ? helpId : null, error ? errorId : null]
      .filter((entry) => entry !== null)
      .join(' ') || undefined;

  const shared = {
    'aria-describedby': describedBy,
    'aria-invalid': error ? true : undefined,
    autoComplete,
    className: 'input',
    id,
    maxLength,
    value,
  };

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {multiline ? (
        <textarea
          {...shared}
          className="input input--multiline"
          onChange={(event) => onChange(event.target.value)}
          rows={MULTILINE_ROWS}
        />
      ) : (
        <input
          {...shared}
          inputMode={inputMode}
          onChange={(event) => onChange(event.target.value)}
          type="text"
        />
      )}
      {help ? (
        <p className="field__help" id={helpId}>
          {help}
        </p>
      ) : null}
      {error ? (
        <p className="field__error" id={errorId}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
