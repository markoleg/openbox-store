'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useItems, useNotificationCount } from '@/context/ItemsProvider'
import type { ListingMargins } from '@/lib/listingMargins'

const DEBOUNCE_MS = 300
const REFRESH = 'listing-margins:refresh'

/** Call after saving rules: a new margin threshold applies to the open catalog at once. */
export const refreshListingMargins = () => { window.dispatchEvent(new Event(REFRESH)) }

/**
 * Margins for the catalog, reloaded when the set of listings changes and when a
 * notification arrives: a new listing gets its CRM answer just before that.
 * Without an answer the cards simply stay without a badge.
 * `margins` is null until the first answer; `reload` resolves to the fresh ones, or null on failure.
 */
export function useListingMargins(): { margins: ListingMargins | null; reload: () => Promise<ListingMargins | null> } {
    const items = useItems(), notifications = useNotificationCount()
    const links = useMemo(() => Array.from(new Set(items.map(item => item.link))).sort().join('\n'), [items])
    const [margins, setMargins] = useState<ListingMargins | null>(null), [refresh, setRefresh] = useState(0)
    const started = useRef(0), shown = useRef(0)
    const reload = useCallback(async () => {
        const request = ++started.current
        try {
            const response = await fetch('/api/review/listing-margins', { cache: 'no-store' })
            if (!response.ok) return null
            const body = await response.json() as { margins: ListingMargins }
            // An older answer that arrives late must not undo a newer one.
            if (request > shown.current) { shown.current = request; setMargins(body.margins) }
            return body.margins
        } catch { return null /* keep the margins already shown */ }
    }, [])
    useEffect(() => {
        const onRefresh = () => setRefresh(value => value + 1)
        window.addEventListener(REFRESH, onRefresh)
        return () => window.removeEventListener(REFRESH, onRefresh)
    }, [])
    useEffect(() => {
        if (!links) return
        const timer = setTimeout(() => void reload(), DEBOUNCE_MS)
        return () => clearTimeout(timer)
    }, [links, notifications, refresh, reload])
    return { margins, reload }
}
