import type {
  AccountSummary,
  Maintenance,
  Property,
} from '@rent-hub/contracts';

import { getMaintenance } from '../../_lib';
import type { ApiResult } from '../../_lib';
import { loadProperties } from '../expenses';

// A maintenance record with the properties its page names.
export interface RecordWithProperties {
  properties: Property[];
  record: Maintenance;
}

export async function loadWithProperties(
  maintenanceId: string,
  account: AccountSummary,
): Promise<ApiResult<RecordWithProperties>> {
  const [record, properties] = await Promise.all([
    getMaintenance(account.id, maintenanceId),
    loadProperties(account.id, account.access),
  ]);

  if (!record.ok) return record;

  if (!properties.ok) return properties;

  return {
    data: { properties: properties.data, record: record.data },
    ok: true,
  };
}
