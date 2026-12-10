import type {
  DatePeriod,
  PortfolioReport,
  PortfolioReportProperty,
} from '@rent-hub/contracts';

import { effectiveEnd, yearPeriod } from '../../domain/index.ts';
import type { ContractRecord } from '../contracts/index.ts';
import { isSigned } from '../notifications/index.ts';
import type { PropertyRecord } from '../portfolio/index.ts';

export interface PortfolioReportInput {
  // Contracts of every status; only signed ones are counted.
  contracts: readonly ContractRecord[];
  // Active and archived properties, already limited to the chosen one.
  properties: readonly PropertyRecord[];
  today: string;
  year: number;
}

function isIn(date: string, period: DatePeriod): boolean {
  return date >= period.startDate && date <= period.endDate;
}

function countOf(
  contracts: readonly ContractRecord[],
  matches: (record: ContractRecord) => boolean,
): number {
  return contracts.filter(matches).length;
}

function summary(
  property: PropertyRecord,
  contracts: readonly ContractRecord[],
  input: PortfolioReportInput,
): PortfolioReportProperty {
  const year = yearPeriod(input.year);

  const own = contracts.filter((record) => record.propertyId === property.id);

  return {
    activeContracts: countOf(own, (record) =>
      isIn(input.today, {
        endDate: effectiveEnd(record),
        startDate: record.startDate,
      }),
    ),
    archived: property.archivedAt !== null,
    contractsEnding: countOf(own, (record) => isIn(effectiveEnd(record), year)),
    contractsStarting: countOf(own, (record) => isIn(record.startDate, year)),
    id: property.id,
    name: property.name,
    roomCount: property.roomCount,
  };
}

/**
 * Each property with its rooms and its signed contracts: those running
 * today, and those that start and end in the year. Active properties come
 * first, then by name.
 */
export function portfolioReport(input: PortfolioReportInput): PortfolioReport {
  const signed = input.contracts.filter(isSigned);

  return {
    properties: input.properties
      .map((property) => summary(property, signed, input))
      .sort(
        (first, second) =>
          Number(first.archived) - Number(second.archived) ||
          first.name.localeCompare(second.name),
      ),
    year: input.year,
  };
}
