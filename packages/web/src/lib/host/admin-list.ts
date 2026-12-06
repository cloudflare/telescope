export interface AdminListPage<T> {
  rows: T[];
  meta: { limit: number; offset: number; hasMore: boolean; total: number };
}
