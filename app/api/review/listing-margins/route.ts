import { NextResponse } from 'next/server';
import { requireOwnerSession } from '@/lib/server/owner';
import { reviewCommandsEnabled } from '@/lib/server/reviewCommands';
import { readListingMargins } from '@/lib/server/listingMargins';

/** CRM answers are private to the owner, so the catalog reads them here and not with the public key. */
export async function GET() {
  try { await requireOwnerSession(); } catch { return NextResponse.json({error:'Unauthorized'},{status:401}); }
  if (!reviewCommandsEnabled()) return NextResponse.json({error:'disabled'},{status:503});
  try {
    return NextResponse.json({margins:await readListingMargins()},{headers:{'Cache-Control':'no-store'}});
  } catch { return NextResponse.json({error:'storage_unavailable'},{status:503}); }
}
