/** CRM margin of the listings on the catalog tab («Оголошення»). */
import { marginBadge, marginPercent, type CardPartNumber } from './reviewBoards.ts';
import type { ErpCheck } from './server/partNumberCheck.ts';

/** The latest CRM answer for a listing, reduced to what the badge needs. */
export type ListingMargin = CardPartNumber & {
  salePriceUsd: number | null;
  checkedAt: string | null;
  /** The threshold of the listing's search, else the global one; null when neither is set. */
  minMargin?: number | null;
};
export type ListingMargins = Record<string, ListingMargin>;

/** The CRM's own formula and its one decimal, for the price the card shows now; null when the margin is unknown. */
function grossPercent(margin: ListingMargin, totalUsd: number): number | null {
  const sale = Number(margin.salePriceUsd);
  return sale > 0 && Number.isFinite(totalUsd) ? Math.round((sale - totalUsd) / sale * 1000) / 10 : null;
}

/**
 * Whether the catalog keeps the listing out of the default view. Like the parser,
 * it compares the whole percent shown, and an unknown margin never hides anything.
 */
export function belowMinMargin(margin: ListingMargin | undefined, totalUsd: number): boolean {
  if (margin?.minMargin == null) return false;
  const percent = marginPercent({ erp_margin_percent: grossPercent(margin, totalUsd) });
  return percent !== null && percent < margin.minMargin;
}

/**
 * What to say after a manual part number was saved or cleared on a catalog card.
 * A card that drops below the threshold leaves the list at once, so the notice says where it went.
 */
export function partNumberNotice(saved: boolean, check: ErpCheck | undefined, margin: ListingMargin | undefined, totalUsd: number): string {
  const done = saved ? 'Партійний збережено.' : 'Ручний партійний прибрано.';
  if (check === 'failed') return `${done} ERP не відповіла — перевірить із наступним сповіщенням.`;
  if (check !== 'checked') return `${done} ERP перевірить із наступним сповіщенням цього оголошення.`;
  if (!margin) return done;
  const percent = marginPercent({ erp_margin_percent: grossPercent(margin, totalUsd) });
  if (percent !== null) return `${done} Маржа ${percent}%${belowMinMargin(margin, totalUsd) ? ' — нижче порогу, картка у фільтрі «Нижче порогу»' : ''}.`;
  if (margin.part_number_status === 'not_in_catalog') return `${done} У каталозі ERP такого номера немає.`;
  if (margin.part_number_status !== 'identified') return `${done} ERP не визначила товар.`;
  return `${done} Маржі немає: ERP не має ціни для цього товару.`;
}

/**
 * Same badge as in Telegram, but for the price the card shows now: the listing
 * may have become cheaper since the CRM answered. The formula and its one
 * decimal are the CRM's own, so an unchanged price gives an unchanged margin.
 */
export function listingMarginBadge(margin: ListingMargin | undefined, totalUsd: number): { text: string; title: string } | null {
  if (!margin) return null;
  const percent = grossPercent(margin, totalUsd);
  if (percent !== null) {
    const text = marginBadge({ erp_margin_percent: percent });
    const day = margin.checkedAt && new Date(margin.checkedAt).toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv' });
    return text ? { text, title: `Маржа від ціни продажу в CRM $${Number(margin.salePriceUsd)}${day ? `, станом на ${day}` : ''}` } : null;
  }
  const text = marginBadge(margin);
  return text ? { text, title: 'Партійний номер не визначено' } : null;
}
