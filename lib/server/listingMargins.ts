import 'server-only';
import { reviewDatabase } from './reviewCommands';
import { readGlobalFilters } from './globalFilters';
import type { ListingMargin, ListingMargins } from '@/lib/listingMargins';
import type { ListingPartNumber } from './reviewBoards';

const PAGE = 1000;
const EVENTS = 'scraped_links.notification_events';
type Row = {
  link: string;
  searchparameters: { min_margin: unknown } | null;
  scraped_links: {
    listing_part_numbers: Pick<ListingPartNumber, 'part_number' | 'status' | 'source' | 'manual_part_number' | 'version'> | null;
    notification_events: { sale_price: number | null; checked_at: string | null }[];
  } | null;
};

const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;

/** The newest CRM answer of every listing in the catalog, in one request per 1000 listings. */
export async function readListingMargins(): Promise<ListingMargins> {
  const margins: ListingMargins = {};
  const globalMinimum = finite((await readGlobalFilters())?.filters.min_margin);
  for (let start = 0; ; start += PAGE) {
    const { data, error } = await reviewDatabase().from('items')
      .select(`link,searchparameters!items_search_parameter_id_fkey(min_margin:filters->min_margin),scraped_links(listing_part_numbers(part_number,status,source,manual_part_number,version),
        notification_events(sale_price:erp_context->margin->salePriceUsd,checked_at:erp_context_at))`)
      .not(`${EVENTS}.erp_context`, 'is', null)
      .order('detected_at', { referencedTable: EVENTS, ascending: false })
      .order('id', { referencedTable: EVENTS, ascending: false })
      .limit(1, { referencedTable: EVENTS })
      .order('id').range(start, start + PAGE - 1);
    if (error) throw new Error('review_storage_failed');
    const rows = (data ?? []) as unknown as Row[];
    for (const { link, searchparameters: search, scraped_links: stored } of rows) {
      const event = stored?.notification_events[0], partNumber = stored?.listing_part_numbers;
      if (!event && !partNumber) continue;
      margins[link] = {
        salePriceUsd: event?.sale_price ?? null, checkedAt: event?.checked_at ?? null,
        part_number: partNumber?.part_number ?? null, part_number_status: partNumber?.status ?? null,
        part_number_source: partNumber?.source ?? null, part_number_version: partNumber?.version ?? null, manual_part_number: partNumber?.manual_part_number ?? null,
        minMargin: finite(search?.min_margin) ?? globalMinimum,
      };
    }
    if (rows.length < PAGE) return margins;
  }
}
