'use client'
import { useEffect, useMemo, useState } from 'react'
import { useItems, useNotificationCount } from '@/context/ItemsProvider'
import type { ListingMargins } from '@/lib/listingMargins'

const DEBOUNCE_MS = 300

/**
 * Margins for the catalog, reloaded when the set of listings changes and when a
 * notification arrives: a new listing gets its CRM answer just before that.
 * Without an answer the cards simply stay without a badge.
 */
export function useListingMargins(): ListingMargins {
    const items = useItems(), notifications = useNotificationCount()
    const links = useMemo(() => Array.from(new Set(items.map(item => item.link))).sort().join('\n'), [items])
    const [margins, setMargins] = useState<ListingMargins>({})
    useEffect(() => {
        if (!links) return
        const controller = new AbortController()
        const timer = setTimeout(async () => {
            try {
                const response = await fetch('/api/review/listing-margins', { signal: controller.signal, cache: 'no-store' })
                if (!response.ok) return
                const body = await response.json() as { margins: ListingMargins }
                if (!controller.signal.aborted) setMargins(body.margins)
            } catch { /* keep the margins already shown */ }
        }, DEBOUNCE_MS)
        return () => { clearTimeout(timer); controller.abort() }
    }, [links, notifications])
    return margins
}
