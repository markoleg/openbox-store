import 'server-only';
import { reviewDatabase } from './reviewCommands';
import type { ListingMargin, ListingMargins } from '@/lib/listingMargins';

const PAGE = 1000;
const EVENTS = 'scraped_links.notification_events';
type Row = {
  link: string;
  scraped_links: {
    listing_part_numbers: { status: ListingMargin['part_number_status']; manual_part_number: string | null } | null;
    notification_events: { sale_price: number | null; checked_at: string | null }[];
  } | null;
};

/** The newest CRM answer of every listing in the catalog, in one request per 1000 listings. */
export async function readListingMargins(): Promise<ListingMargins> {
  const margins: ListingMargins = {};
  for (let start = 0; ; start += PAGE) {
    const { data, error } = await reviewDatabase().from('items')
      .select(`link,scraped_links(listing_part_numbers(status,manual_part_number),
        notification_events(sale_price:erp_context->margin->salePriceUsd,checked_at:erp_context_at))`)
      .not(`${EVENTS}.erp_context`, 'is', null)
      .order('detected_at', { referencedTable: EVENTS, ascending: false })
      .order('id', { referencedTable: EVENTS, ascending: false })
      .limit(1, { referencedTable: EVENTS })
      .order('id').range(start, start + PAGE - 1);
    if (error) throw new Error('review_storage_failed');
    const rows = (data ?? []) as unknown as Row[];
    for (const { link, scraped_links: stored } of rows) {
      const event = stored?.notification_events[0], partNumber = stored?.listing_part_numbers;
      if (!event && !partNumber) continue;
      margins[link] = {
        salePriceUsd: event?.sale_price ?? null, checkedAt: event?.checked_at ?? null,
        part_number_status: partNumber?.status ?? null, manual_part_number: partNumber?.manual_part_number ?? null,
      };
    }
    if (rows.length < PAGE) return margins;
  }
}
