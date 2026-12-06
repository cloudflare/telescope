<script lang="ts" generics="T extends object">
  import type { Snippet } from 'svelte';
  import type { AdminResource } from '../../host/admin-data.ts';
  import type { AdminListPage } from '../../host/admin-list.ts';
  import type { TableColumn, TableAction } from '@corridora/design-system/types.ts';
  import type { FilterSort, FilterState } from '@corridora/design-system/filter-state.ts';
  import { adminPageHref } from '../../host/admin-query.ts';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import DataTable from '@corridora/design-system/components/DataTable.svelte';
  import AdminPageState from './AdminPageState.svelte';
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import {useRequestActivity} from '../../host/request-activity.svelte.ts';
  const activity=useRequestActivity();
  let { label, resource, columns, pathname, params, offsetKey = 'offset', rowKey, rowLabel,
    selectedId, onSelect, onRetry, loading = false, detail, expandedRowKeys = $bindable<string[]>([]), showPagination = true,
    onPage, headerActions, controls, showFiltering = true, filterState, sortable = true, serverSort, onServerSort, actions: tableActions = [], rowActions, subtitle }: {
    label: string; resource: AdminResource<AdminListPage<T>>; columns: TableColumn<T>[];
    pathname: string; params: URLSearchParams; offsetKey?: string;
    rowKey: (row: T) => string; rowLabel: (row: T) => string;
    selectedId?: string; onSelect?: (row: T) => void; onRetry?: () => void; loading?: boolean;
    detail?: Snippet<[T]>; expandedRowKeys?: string[]; showPagination?: boolean; onPage?: (offset: number) => void;
    headerActions?: Snippet;
    /** Controls rendered at the top of the panel body, including empty and unavailable states. */
    controls?: Snippet;
    showFiltering?: boolean;
    /** Applied local filters supplied by controls outside the results panel. */
    filterState?: FilterState;
    sortable?: boolean;
    serverSort?: FilterSort;
    onServerSort?: (sort: FilterSort) => void | Promise<void>;
    actions?: TableAction<T>[];
    rowActions?: Snippet<[T]>;
    subtitle?: string;
  } = $props();
  const meta = $derived(resource.data?.meta);
  const count = $derived(resource.data?.rows.length ?? 0);
  const pageHref = (offset: number) => adminPageHref(pathname, params, offset, offsetKey);
  function selectPage(event: MouseEvent, offset: number) {
    if(activity?.busy){event.preventDefault();return;}
    if (!onPage || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); onPage(offset);
  }
</script>
{#snippet pagination()}
  {#if meta && !loading}
    <ButtonGroup label={`${label} pagination`} align="between">
      <span class="count">{count ? meta.offset + 1 : 0}–{count ? meta.offset + count : 0} of {meta.total}</span>
      <span class="paging">
        {#if meta.offset > 0}<a href={pageHref(Math.max(0, meta.offset - meta.limit))} onclick={event => selectPage(event, Math.max(0, meta.offset - meta.limit))}>Previous</a>{/if}
        {#if meta.hasMore && meta.offset < 100_000}<a href={pageHref(meta.offset + meta.limit)} onclick={event => selectPage(event, meta.offset + meta.limit)}>Next</a>{/if}
      </span>
    </ButtonGroup>
  {/if}
{/snippet}
<Panel title={label} subtitle={subtitle} variant="table" footer={showPagination ? pagination : undefined}>
  {#snippet actions()}{#if headerActions}{@render headerActions()}{/if}{/snippet}
  {#if controls}{@render controls()}{/if}
  <AdminPageState status={resource.status} message={resource.message} partial={resource.partial}
    statusCode={resource.statusCode} {loading} {onRetry} retryHref={`${pathname}${params.size ? `?${params}` : ''}`}/>
  {#if resource.data && count > 0 && !loading && (resource.status === 'ready' || resource.status === 'empty')}
    <DataTable rows={resource.data.rows} {columns} {rowKey} {rowLabel} label={label} {sortable} {serverSort} {onServerSort} groupable={false}
      recordsScope={meta && (meta.offset > 0 || meta.hasMore || meta.total > count) ? 'page' : 'all'}
      showControls={false} {showFiltering} {filterState} showPagination={false} expandable={!!detail} {detail}
      bind:expandedRowKeys selectedRowKey={selectedId} onRowSelect={onSelect} {rowActions} actions={tableActions}/>
  {/if}
</Panel>
<style>
  .paging { display: inline-flex; align-items: center; gap: var(--space-1); }
  .count { color: var(--muted); font-size: var(--font-size-nested); line-height: var(--line-height-caption); font-variant-numeric: tabular-nums; }
</style>
