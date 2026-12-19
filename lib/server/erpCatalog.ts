import 'server-only';
import {erpConfigured,postToErp} from './erpRequest';
import type {CatalogMatch} from '@/lib/reviewBoards';

// The CRM's POST /integrations/zhezhemon/catalog-search. Unset means the picker stays a plain input.
const URL = process.env.ERP_CATALOG_SEARCH_URL;

export const catalogSearchEnabled = () => erpConfigured(URL);

/** The CRM's purchase-picker search: same matches and order, at most 20. */
export async function searchCatalog(query: string): Promise<CatalogMatch[]> {
  if (!erpConfigured(URL)) throw new Error('catalog_search_disabled');
  const data = await postToErp(URL, {query, limit: 20}) as {items?: unknown};
  if (!Array.isArray(data.items)) throw new Error('catalog_search_invalid');
  return data.items.flatMap((item): CatalogMatch[] => {
    const {id, modelNumber, name, fullName} = (item ?? {}) as Record<string, unknown>;
    return Number.isSafeInteger(id) && typeof modelNumber === 'string' && modelNumber
      ? [{id: id as number, modelNumber, name: typeof name === 'string' ? name : null, fullName: typeof fullName === 'string' ? fullName : null}]
      : [];
  });
}
