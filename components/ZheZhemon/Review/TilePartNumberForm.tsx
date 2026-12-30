'use client'
import {useEffect,useRef,useState} from 'react'
import {PART_NUMBER_PATTERN,normalizePartNumber,type CardPartNumber} from '@/lib/reviewBoards'
import {savePartNumber,explainError} from '@/lib/reviewClient'
import type {PartNumberResult} from '@/lib/server/reviewBoards'
import PartNumberInput from './PartNumberInput'
import styles from './Boards.module.css'

export default function TilePartNumberForm({link,card,expanded,onClose,onSaved}:{link:string;card:CardPartNumber;expanded:boolean;onClose:()=>void;onSaved:(result:PartNumberResult,saved:string|null)=>void}) {
    const manual=card.manual_part_number ?? null,version=card.part_number_version ?? null;
    const [base,setBase]=useState({manual,version}),[value,setValue]=useState(manual ?? ''),[pending,setPending]=useState(false),[message,setMessage]=useState('');
    const saving=useRef(false),normalized=normalizePartNumber(value),dirty=normalized!==base.manual;
    const invalid=normalized!==null && !PART_NUMBER_PATTERN.test(normalized);
    const changed=(version ?? -1)>(base.version ?? -1);
    useEffect(()=>{
        if(!dirty && !pending && (version ?? -1)>=(base.version ?? -1)) {
            setBase({manual,version});setValue(manual ?? '');
        }
    },[manual,version,dirty,pending,base.version]);
    async function save(next:string|null) {
        if(saving.current || changed)return;
        saving.current=true;setPending(true);setMessage('');
        try {
            const result=await savePartNumber({link,partNumber:next,version:base.version});
            if(result.status==='applied' || result.status==='noop') {
                const saved=result.partNumber;
                setBase({manual:saved?.manual_part_number ?? next,version:saved?.version ?? base.version});setValue(saved?.manual_part_number ?? next ?? '');
                setMessage(next?'Збережено.':'Ручне значення прибрано.');
                onClose();
            } else if(result.status==='conflict')setMessage('Номер уже змінено. Онови значення перед збереженням.');
            else setMessage(result.reason==='invalid_part_number'?'Невірний формат номера.':'Не вдалося зберегти номер.');
            if(result.status!=='rejected')onSaved(result,next);
        } catch(error) {setMessage(explainError(error))}
        finally {saving.current=false;setPending(false)}
    }
    return <div className={styles.tilePartNumber} hidden={!expanded}>
        <form className={styles.tilePartNumberForm} onSubmit={event=>{event.preventDefault();if(!invalid && dirty && normalized!==null)void save(normalized)}}>
            <label><span className={styles.srOnly}>Партійний номер</span><PartNumberInput value={value} disabled={pending} onChange={setValue}
                placeholder={card.part_number ?? 'Номер або назва'} invalid={invalid}/></label>
            <button type="submit" disabled={pending || changed || invalid || !dirty || normalized===null}>Зберегти</button>
            {base.manual && <button type="button" disabled={pending || changed} onClick={()=>void save(null)}>Очистити</button>}
            <button type="button" disabled={pending} aria-label="Закрити редагування партійного" onClick={()=>{setValue(base.manual ?? '');setMessage('');onClose()}}>×</button>
        </form>
        {invalid && <p className={styles.muted}>3–64 символи: латинські літери, цифри, /, +, -.</p>}
        {changed && dirty && <p className={styles.muted}>Номер змінився в іншому місці. <button type="button" disabled={pending} onClick={()=>{setBase({manual,version});setValue(manual ?? '');setMessage('')}}>Оновити значення</button></p>}
        {message && <p role="status" className={styles.muted}>{message}</p>}
    </div>
}
