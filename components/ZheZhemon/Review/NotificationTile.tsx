'use client'
import {useState} from 'react'
import {PanelRight} from 'lucide-react'
import {dateLabel,shortDateLabel,eventLabels,eventEmoji,marginBadge,partNumberBadge,type BoardCard} from '@/lib/reviewBoards'
import {availablePhotos,type ListingPhoto} from '@/lib/listingPhotos'
import {stockLabel} from '@/lib/reviewStock'
import {outcomeLabels} from '@/lib/reviewKeyboard'
import TileActions from './TileActions'
import TilePartNumberForm from './TilePartNumberForm'
import {PartNumberTag} from './PartNumberForm'
import {ErpPurchaseTag} from './ErpPurchases'
import CardFacts from './CardFacts'
import SearchLink from './SearchLink'
import styles from './Boards.module.css'

export default function NotificationTile({card,onChanged,onOpen,onPhotos}:{card:BoardCard;onChanged:()=>void;onOpen:(action?:'bug')=>void;onPhotos:(photos:ListingPhoto[])=>void}) {
    const photos=availablePhotos(card.photos ?? []),cover=photos[0], [failed,setFailed]=useState<string|null>(null);
    const [partNumberOpen,setPartNumberOpen]=useState(false);
    return <article className={styles.tile}>
        <div className={styles.tileHeading}>
            <a className={styles.tileTitle} href={card.link} target="_blank" rel="noopener noreferrer">{marginBadge(card)}{card.title}</a>
            <button className={styles.drawerButton} aria-label={`Відкрити картку: ${card.title}`} title="Відкрити картку" onClick={()=>onOpen()}><PanelRight size={17}/></button>
        </div>
        <CardFacts card={card}/>
        <div className={styles.tileOverview} data-photo={!!cover}>
            {cover && <button className={styles.tilePhoto} aria-label={`Переглянути фото: ${card.title}`} onClick={()=>onPhotos(photos)}>
                {failed===cover.source_url?<span>Фото недоступне</span>:
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cover.source_url} alt={card.title} loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(cover.source_url)}/>}
                {photos.length>1 && <span className={styles.photoCount}>{photos.length} фото</span>}
            </button>}
            <div className={styles.tileFacts}>
                <div className={styles.priceRow}><span className={styles.price}>{card.price===null?'Ціна невідома':`${card.price} ${card.currency ?? ''}`}</span>
                    <span className={styles.muted} title="Кількість на момент сповіщення">📦 {stockLabel(card.stock_quantity)}</span></div>
                <div className={styles.tags}><span className={styles.kindEmoji} title={eventLabels[card.kind] ?? card.kind} aria-label={eventLabels[card.kind] ?? card.kind}>{eventEmoji[card.kind] ?? eventLabels[card.kind] ?? card.kind}</span>
                    {card.stage==='new' && (card.same_link_new ?? 0)>1 && <span title="Стільки карток цього оголошення зараз у «Нових», разом із цією">×{card.same_link_new} у «Нових»</span>}<ErpPurchaseTag card={card}/>
                    <button className={styles.partNumberToggle} aria-label={`Змінити партійний номер: ${partNumberBadge(card).label}`} aria-expanded={partNumberOpen}
                        title="Задати партійний вручну" onClick={()=>setPartNumberOpen(value=>!value)}><PartNumberTag card={card}/></button>
                </div>
                <p className={`${styles.muted} ${styles.tileMeta}`}><time className={styles.tileTime} dateTime={card.sent_at} title={dateLabel(card.sent_at)}>{shortDateLabel(card.sent_at)}</time> · <SearchLink card={card}/></p>
                {card.stage==='processed' && <span>{card.outcome?outcomeLabels[card.outcome]:card.legacy_outcome==='manual_bought'?'Старе «Купив» · без ERP':'Старе «Приховав би»'}</span>}
            </div>
        </div>
        <TilePartNumberForm link={card.link} card={card} expanded={partNumberOpen} onClose={()=>setPartNumberOpen(false)} onSaved={()=>onChanged()}/>
        {card.stage==='new' && <TileActions card={card} onChanged={onChanged} onOpen={onOpen}/>}
    </article>
}
