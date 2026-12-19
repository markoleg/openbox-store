/** CRM margin of the listings on the catalog tab («Оголошення»). */
import { marginBadge, type CardPartNumber } from './reviewBoards.ts';

/** The latest CRM answer for a listing, reduced to what the badge needs. */
export type ListingMargin = Pick<CardPartNumber, 'part_number_status' | 'manual_part_number'> & {
  salePriceUsd: number | null;
  checkedAt: string | null;
};
export type ListingMargins = Record<string, ListingMargin>;

/**
 * Same badge as in Telegram, but for the price the card shows now: the listing
 * may have become cheaper since the CRM answered. The formula and its one
 * decimal are the CRM's own, so an unchanged price gives an unchanged margin.
 */
export function listingMarginBadge(margin: ListingMargin | undefined, totalUsd: number): { text: string; title: string } | null {
  if (!margin) return null;
  const sale = Number(margin.salePriceUsd);
  if (sale > 0 && Number.isFinite(totalUsd)) {
    const text = marginBadge({ erp_margin_percent: Math.round((sale - totalUsd) / sale * 1000) / 10 });
    const day = margin.checkedAt && new Date(margin.checkedAt).toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv' });
    return text ? { text, title: `Маржа від ціни продажу в CRM $${sale}${day ? `, станом на ${day}` : ''}` } : null;
  }
  const text = marginBadge(margin);
  return text ? { text, title: 'Партійний номер не визначено' } : null;
}
