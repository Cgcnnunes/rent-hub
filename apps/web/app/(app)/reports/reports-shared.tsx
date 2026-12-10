'use client';

import {
  AccessLevelEnum,
  AreaEnum,
  ErrorCodeEnum,
  TimeZoneEnum,
} from '@rent-hub/contracts';
import type { Area, AreaAccess } from '@rent-hub/contracts';
import { LOCALE, MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

import { RetryNotice } from '../../_components';
import { MIDDAY_SUFFIX, areaFailureMessage, isSingular } from '../../_lib';
import type { ApiFailure } from '../../_lib';

const FIRST_DAY_SUFFIX = '-01';

const MONTH_NAME = new Intl.DateTimeFormat(LOCALE, {
  month: 'long',
  timeZone: TimeZoneEnum.UTC,
});

export function reads(access: AreaAccess, area: Area): boolean {
  return access[area] !== AccessLevelEnum.NO_ACCESS;
}

// The reports each member may open, as the API allows them.
export function reportAccess(access: AreaAccess) {
  return {
    expenses: reads(access, AreaEnum.EXPENSES),
    payments: reads(access, AreaEnum.PAYMENTS),
    portfolio:
      reads(access, AreaEnum.PROPERTIES) && reads(access, AreaEnum.CONTRACTS),
  };
}

// The name of a month given as YYYY-MM, starting with a capital: "Março".
export function monthName(month: string): string {
  const name = MONTH_NAME.format(
    new Date(`${month}${FIRST_DAY_SUFFIX}${MIDDAY_SUFFIX}`),
  );

  return `${name.charAt(0).toLocaleUpperCase(LOCALE)}${name.slice(1)}`;
}

// A number with the noun that agrees with it: "1 quarto", "3 quartos".
export function counted(count: number, one: string, many: string): string {
  return `${count} ${isSingular(count) ? one : many}`;
}

const FAILURE_MESSAGES: Record<string, string> = {
  [ErrorCodeEnum.FORBIDDEN]: MESSAGES.portfolioErrorForbidden,
};

export function reportFailure(failure: ApiFailure): string {
  return areaFailureMessage(failure, FAILURE_MESSAGES);
}

export function ReportLoadFailure({
  failure,
  onRetry,
}: {
  failure: ApiFailure;
  onRetry: () => void;
}): ReactNode {
  return <RetryNotice message={reportFailure(failure)} onRetry={onRetry} />;
}
