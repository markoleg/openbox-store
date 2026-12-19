/**
 * The CRM's POST /integrations/zhezhemon/listing-context as the dashboard uses it.
 * Same request and the same reading of the answer as Zhezhemon's erp_context.py,
 * so a number checked on save and one checked by a notification look alike.
 */
import type { PartNumberSource, PartNumberStatus } from './reviewBoards.ts';

/** A notification of the listing, as stored when it was announced. */
export type AnnouncedListing = {
  link: string; title: string | null; totalUsd: string | null; condition: string | null;
  mpn: string | null; aspects: unknown;
};
export type ErpContextRequest = {
  ebayItemId: string; title: string; mpn: string | null; conditionClass: 'NEW' | 'OPENBOX'; totalUsd: number; partNumber?: string;
};
export type PartNumberState = {
  part_number: string | null; status: PartNumberStatus; source: PartNumberSource | null; crm_product_id: number | null;
};

const TEXT_LIMIT = 500, PART_NUMBER_LIMIT = 64;
const conditionClasses: Record<string, 'NEW' | 'OPENBOX'> = { '1000': 'NEW', '1500': 'OPENBOX' };
const matchSources: Record<string, PartNumberSource> = { MANUAL: 'manual', PURCHASE_HISTORY: 'purchase', MPN: 'mpn', TITLE: 'title' };
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** The seller's MPN: top-level field first, then the MPN aspect. */
export function listingMpn({ mpn, aspects }: Pick<AnnouncedListing, 'mpn' | 'aspects'>): string | null {
  if (mpn) return mpn;
  const aspect = Array.isArray(aspects) ? aspects.find(a => object(a) && a.name === 'MPN' && a.value) : null;
  return aspect ? String(aspect.value) : null;
}

/** null when the CRM cannot describe the listing: another condition, no price or no title. */
export function erpContextRequest(listing: AnnouncedListing, manual: string | null): ErpContextRequest | null {
  const ebayItemId = /\/itm\/(?:[^/]+\/)*(\d+)/.exec(listing.link)?.[1];
  const conditionClass = conditionClasses[listing.condition ?? ''];
  const totalUsd = listing.totalUsd ? Number(listing.totalUsd) : NaN;
  if (!ebayItemId || !conditionClass || !listing.title || !Number.isFinite(totalUsd) || totalUsd < 0) return null;
  return {
    ebayItemId, title: listing.title.slice(0, TEXT_LIMIT), mpn: listingMpn(listing)?.slice(0, TEXT_LIMIT) ?? null,
    conditionClass, totalUsd, ...(manual ? { partNumber: manual } : {}),
  };
}

/** What a CRM answer means for listing_part_numbers. */
export function partNumberState(context: Record<string, unknown>, mpn: string | null, manual: string | null): PartNumberState {
  const { product, match, unmatchedPartNumber: unmatched } = context;
  const source = matchSources[String(match)];
  if (object(product) && product.modelNumber && source) {
    return {
      part_number: String(product.modelNumber).slice(0, PART_NUMBER_LIMIT), status: 'identified', source,
      crm_product_id: Number.isSafeInteger(product.id) ? product.id as number : null,
    };
  }
  if (unmatched) {
    const inMpn = !!mpn && mpn.toUpperCase().includes(String(unmatched).toUpperCase());
    return {
      part_number: String(unmatched).slice(0, PART_NUMBER_LIMIT), status: 'not_in_catalog',
      source: manual ? 'manual' : inMpn ? 'mpn' : 'title', crm_product_id: null,
    };
  }
  // The manual source tells «ERP не визначила» from a number the CRM has not seen yet.
  return { part_number: null, status: match === 'AMBIGUOUS' ? 'ambiguous' : 'unknown', source: manual ? 'manual' : null, crm_product_id: null };
}
