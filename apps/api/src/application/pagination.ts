export const DEFAULT_PAGE_SIZE = 25;

export const MAXIMUM_PAGE_SIZE = 100;

/** Which page of a list is asked for: how many items, and the last item of the page before. */
export interface PageRequest {
  cursor: string | null;
  limit: number;
}
