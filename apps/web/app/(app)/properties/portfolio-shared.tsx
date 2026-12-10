'use client';

import type { PropertyType } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ErrorCodeEnum, IDENTIFIER_PATTERN } from '@rent-hub/contracts';

import {
  FieldNotes,
  PageHeader,
  Panel,
  RetryNotice,
  useFieldIds,
} from '../../_components';
import type { ApiFailure, ApiResult } from '../../_lib';
import { areaFailureMessage } from '../../_lib';
import { PageParameterEnum, PagePathEnum } from '../../_lib';

const MULTILINE_ROWS = 4;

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
  return areaFailureMessage(failure, FAILURE_MESSAGES);
}

export function viewPropertyPath(propertyId: string): string {
  return `${PagePathEnum.VIEW_PROPERTY}?${PageParameterEnum.ID}=${propertyId}`;
}

export function editPropertyPath(propertyId: string): string {
  return `${PagePathEnum.EDIT_PROPERTY}?${PageParameterEnum.ID}=${propertyId}`;
}

export function editTenantPath(tenantId: string, propertyId: string): string {
  return `${PagePathEnum.EDIT_TENANT}?${PageParameterEnum.ID}=${tenantId}&${PageParameterEnum.PROPERTY}=${propertyId}`;
}

function identifier(value: string | null): string | null {
  return value !== null && IDENTIFIER_PATTERN.test(value) ? value : null;
}

export function useRecordId(): string | null {
  return identifier(useSearchParams().get(PageParameterEnum.ID));
}

export function usePropertyId(): string | null {
  return identifier(useSearchParams().get(PageParameterEnum.PROPERTY));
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

// Shows why loading failed, with a button that tries again.
export type FailureView = (props: {
  failure: ApiFailure;
  onRetry: () => void;
}) => ReactNode;

// The loading notice, or the failure with a retry button, while the data is not ready.
export function LoadPending({
  failure: Failure,
  onRetry,
  state,
}: {
  failure: FailureView;
  onRetry: () => void;
  state: Exclude<Load<unknown>, { status: 'ready' }>;
}): ReactNode {
  return state.status === 'failed' ? (
    <Failure failure={state.failure} onRetry={onRetry} />
  ) : (
    <p role="status">{MESSAGES.loading}</p>
  );
}

// A record page while its record loads or after loading failed.
export function PendingPage({
  back,
  description,
  failure,
  onRetry,
  panelTitle,
  state,
  title,
}: {
  back: ReactNode;
  description: string;
  failure: FailureView;
  onRetry: () => void;
  panelTitle: string;
  state: Exclude<Load<unknown>, { status: 'ready' }>;
  title: string;
}): ReactNode {
  return (
    <>
      <PageHeader description={description} title={title} />
      <Panel title={panelTitle}>
        <LoadPending failure={failure} onRetry={onRetry} state={state} />
      </Panel>
      {back}
    </>
  );
}

export function LoadFailure({
  failure,
  onRetry,
}: {
  failure: ApiFailure;
  onRetry: () => void;
}): ReactNode {
  return <RetryNotice message={portfolioFailure(failure)} onRetry={onRetry} />;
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
  const { describedBy, errorId, helpId, id } = useFieldIds(help, error);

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
      <FieldNotes error={error} errorId={errorId} help={help} helpId={helpId} />
    </div>
  );
}
