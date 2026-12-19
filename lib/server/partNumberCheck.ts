import 'server-only';
import { reviewDatabase } from './reviewCommands';
import { erpConfigured, postToErp } from './erpRequest';
import type { ListingPartNumber } from './reviewBoards';
import { erpContextRequest, listingMpn, partNumberState, type AnnouncedListing, type ErpContextRequest } from '@/lib/erpContext';

// The neighbour of the catalog search on the same CRM controller, so one URL configures both.
const URL = process.env.ERP_CATALOG_SEARCH_URL?.replace(/\/catalog-search\/?$/, '/listing-context');
// A link may have been announced dozens of times; only the recent cards are worth a margin.
const EVENTS = 5;
const COLUMNS = 'part_number,status,source,manual_part_number,manual_by,manual_at,version,crm_checked_at';

/** checked: the CRM answered; failed: it did not; skipped: it cannot price this listing (or is not configured). */
export type ErpCheck = 'checked' | 'failed' | 'skipped';
type Row = {
  id: string; condition: string | null;
  preflight: { title: string | null; total: string | null } | null;
  snapshot: { mpn: string | null; aspects: unknown } | null;
};
type Answer = Record<string, unknown>;

async function recentEvents(link: string): Promise<{ id: string; listing: AnnouncedListing }[]> {
  const { data, error } = await reviewDatabase().from('notification_events')
    .select(`id,condition:search_snapshot->params->>condition,
      preflight:notification_preflights!inner(title:effective_item->>title,total:effective_item->>total_price),
      snapshot:listing_snapshots!notification_events_preflight_snapshot_id_link_fkey(mpn:raw_payload->>mpn,aspects:raw_payload->localizedAspects)`)
    .eq('link', link).not('notification_preflights.effective_item', 'is', null)
    .order('detected_at', { ascending: false }).order('id', { ascending: false }).limit(EVENTS);
  if (error) throw new Error('review_storage_failed');
  return (data as unknown as Row[]).map(({ id, condition, preflight, snapshot }) => ({ id, listing: {
    link, condition, title: preflight?.title ?? null, totalUsd: preflight?.total ?? null,
    mpn: snapshot?.mpn ?? null, aspects: snapshot?.aspects ?? null,
  } }));
}

/**
 * Ask the CRM about a part number right after it was saved or cleared, instead
 * of waiting for the link's next notification. The answer lands where that
 * notification would put it: the listing's part number and the margin of its
 * recent cards, each for its own price. Telegram messages already sent stay as
 * they are. The saved value is committed before this runs, so a failure only
 * leaves the number waiting; the next notification asks again.
 */
export async function checkPartNumber(link: string, saved: ListingPartNumber): Promise<{ check: ErpCheck; partNumber: ListingPartNumber }> {
  if (!erpConfigured(URL)) return { check: 'skipped', partNumber: saved };
  const url = URL, manual = saved.manual_part_number;
  try {
    const events = (await recentEvents(link)).flatMap(({ id, listing }) => {
      const request = erpContextRequest(listing, manual);
      return request ? [{ id, listing, request }] : [];
    });
    if (!events.length) return { check: 'skipped', partNumber: saved };
    // Repeated notifications often carry the same price: ask once for equal requests.
    const asked = new Map<string, Promise<Answer | null>>();
    const ask = (request: ErpContextRequest) => {
      const key = JSON.stringify(request);
      const answer = asked.get(key) ?? postToErp(url, request).then(
        body => body && typeof body === 'object' && !Array.isArray(body) ? body as Answer : null,
        error => { console.error('Part number check failed:', error instanceof Error ? error.message : error); return null; });
      asked.set(key, answer);
      return answer;
    };
    const answers = await Promise.all(events.map(event => ask(event.request)));
    if (!answers[0]) return { check: 'failed', partNumber: saved };

    const db = reviewDatabase(), now = new Date().toISOString();
    // The version guard drops the answer when somebody changed the number meanwhile.
    const { data: current, error } = await db.from('listing_part_numbers')
      .update({ ...partNumberState(answers[0], listingMpn(events[0].listing), manual), crm_checked_at: now, updated_at: now })
      .eq('link', link).eq('version', saved.version).select(COLUMNS).maybeSingle();
    if (error) throw new Error('review_storage_failed');
    if (!current) return { check: 'failed', partNumber: saved };
    const written = await Promise.all(events.map((event, i) => answers[i] && db.from('notification_events')
      .update({ erp_context: answers[i], erp_context_status: 'ok', erp_context_at: now }).eq('id', event.id)));
    if (written.some(result => result?.error)) console.error('Part number check: some card margins were not stored');
    return { check: 'checked', partNumber: current as unknown as ListingPartNumber };
  } catch (error) {
    console.error('Part number check failed:', error instanceof Error ? error.message : error);
    return { check: 'failed', partNumber: saved };
  }
}
