import { PROPERTY_TYPES } from '@rent-hub/contracts';
import type { PropertyType } from '@rent-hub/contracts';

export interface Blocks {
  commitments: boolean;
  documents: boolean;
  history: boolean;
}

export const NO_BLOCKS: Blocks = {
  commitments: false,
  documents: false,
  history: false,
};

export type BlockReason = 'commitments' | 'documents' | 'history';

export function isPropertyType(value: unknown): value is PropertyType {
  return PROPERTY_TYPES.some((type) => type === value);
}

export function archiveBlock(blocks: Blocks): BlockReason | null {
  return blocks.commitments ? 'commitments' : null;
}

export function deletionBlock(blocks: Blocks): BlockReason | null {
  if (blocks.commitments) return 'commitments';

  if (blocks.history) return 'history';

  return blocks.documents ? 'documents' : null;
}
