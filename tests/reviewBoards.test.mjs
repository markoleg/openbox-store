import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseBoardQuery,tabFilters,searchLabel,parsePartNumberRequest,partNumberBadge,erpPurchaseBadge,manualPurchaseBadge,listingFactsLabel,marginBadge,marginNote,shortDateLabel} from '../lib/reviewBoards.ts';
import {belowMinMargin,listingMarginBadge,partNumberNotice} from '../lib/listingMargins.ts';
import {estimatedQuantity,stockLabel,projectStock} from '../lib/reviewStock.ts';
import {safePhoto,availablePhotos} from '../lib/listingPhotos.ts';
const id='11111111-1111-4111-8111-111111111111';
test('manual total is not added to confirmed ERP units or silently inferred from unknown quantity',()=>{
  const card={manual_purchase_quantity:2,manual_purchase_pending_units:2,erp_purchases:0,erp_unknown_quantities:0};
  assert.equal(manualPurchaseBadge(card),'Купив · вручну · 2 шт.');
  assert.equal(manualPurchaseBadge({...card,erp_purchases:1,manual_purchase_pending_units:1}),'Купив · вручну · ще 1 шт. без ERP');
  assert.equal(manualPurchaseBadge({...card,erp_purchases:2,manual_purchase_pending_units:0}),null);
  assert.equal(manualPurchaseBadge({...card,erp_purchases:1,erp_unknown_quantities:1,manual_purchase_pending_units:null}),
    'Купив · вручну 2 шт. · звірити кількість ERP');
});
const stock=(extra={})=>({estimatedAvailabilityStatus:'IN_STOCK',deliveryOptions:['SHIP_TO_HOME'],...extra});

test('gallery accepts saved eBay photos, rejects foreign sources and removes duplicates in order',()=>{
  for(const url of ['https://i.ebayimg.com/one.jpg','https://ebayimg.com/two.jpg'])assert.equal(safePhoto(url),true);
  for(const url of ['http://i.ebayimg.com/one.jpg','https://evil-ebayimg.com/one.jpg','https://i.ebayimg.com.evil.test/a',
    'https://user:pass@i.ebayimg.com/a','https://i.ebayimg.com:8080/a','javascript:alert(1)','garbage'])assert.equal(safePhoto(url),false);
  const first={source_url:'https://i.ebayimg.com/one.jpg',status:'url_only'},second={source_url:'https://i.ebayimg.com/two.jpg',status:'archived'};
  assert.deepEqual(availablePhotos([first,{source_url:'https://evil.test/a',status:'url_only'},first,second]),[first,second]);
});
test('quantity follows backend field, threshold and delivery rules without inventing stock',()=>{
  const quantity=entries=>estimatedQuantity(entries);
  assert.deepEqual(quantity([stock({estimatedAvailableQuantity:3})]),{value:3,relation:'approx'});
  assert.deepEqual(quantity([stock({estimatedRemainingQuantity:4})]),{value:4,relation:'approx'});
  assert.deepEqual(quantity([stock({estimatedAvailableQuantity:99,availabilityThresholdType:'MORE_THAN',availabilityThreshold:10})]),{value:10,relation:'more_than'});
  const shipping=stock({estimatedAvailableQuantity:2});
  assert.deepEqual(quantity([shipping,shipping,stock({deliveryOptions:['IN_STORE_PICKUP'],estimatedAvailableQuantity:50})]),{value:2,relation:'approx'});
  assert.deepEqual(quantity([stock({deliveryOptions:[],estimatedAvailableQuantity:2})]),{value:2,relation:'approx'});
  for(const entries of [null,[],{},[null],[stock()],
    [shipping,stock({estimatedAvailableQuantity:3})],[shipping,stock()],
    [stock({deliveryOptions:['IN_STORE_PICKUP'],estimatedAvailableQuantity:2})],
    [stock({estimatedAvailableQuantity:2,estimatedRemainingQuantity:3})],
    [stock({estimatedAvailabilityStatus:'OUT_OF_STOCK',estimatedAvailableQuantity:2})],
    [stock({estimatedSoldQuantity:99})],
    [stock({availabilityThresholdType:'FUTURE',availabilityThreshold:10,estimatedAvailableQuantity:99})],
    [stock({deliveryOptions:'SHIP_TO_HOME',estimatedAvailableQuantity:2})],
    ...[0,-1,1.5,'2',true,Number.NaN].map(q=>[stock({estimatedAvailableQuantity:q})])])assert.equal(quantity(entries),null);
  assert.equal(stockLabel(null),'Кількість невідома');
  assert.equal(stockLabel({value:2,relation:'approx'}),'≈2 шт.');
  assert.equal(stockLabel({value:10,relation:'more_than'}),'понад 10 шт.');
});
test('compact stock projection preserves historical pointers and strips evidence without mutating input',()=>{
  const row={id,stock_snapshot_id:'snapshot',stock_observed_at:'2026-09-15T10:00:00Z',stock_evidence:[stock({estimatedAvailableQuantity:3})]};
  const before=structuredClone(row), result=projectStock(row);
  assert.deepEqual(row,before);
  assert.deepEqual(result,{id,stock_snapshot_id:row.stock_snapshot_id,stock_observed_at:row.stock_observed_at,stock_quantity:{value:3,relation:'approx'}});
  assert.equal('stock_evidence' in result,false);
  assert.equal(projectStock({stock_evidence:null}).stock_quantity,null);
  assert.equal(projectStock({stock_evidence:[stock({estimatedAvailableQuantity:3}),stock({deliveryOptions:['IN_STORE_PICKUP'],estimatedAvailabilityStatus:'OUT_OF_STOCK'})]}).stock_quantity,null);
});

test('missing search title never implies deletion; deleted search keeps historical label',()=>{
  assert.equal(searchLabel({search_id:1,search_name:null}),'Пошук #1');
  assert.equal(searchLabel({search_id:null,search_name:'Original'}),'Original (пошук видалено)');
  assert.equal(searchLabel({search_id:1,search_name:'Original'}),'Original');
});
test('part number request is normalized like the RPC and never carries an actor',()=>{
  const body=(extra={})=>({commandId:id,link:'https://www.ebay.com/itm/123',partNumber:' mxp93ll/a ',version:3,...extra});
  assert.deepEqual(parsePartNumberRequest(body()),{commandId:id,link:'https://www.ebay.com/itm/123',partNumber:'MXP93LL/A',version:3});
  assert.equal(parsePartNumberRequest(body({partNumber:null,version:null})).partNumber,null);
  assert.equal(parsePartNumberRequest(body({partNumber:'   '})).partNumber,null);
  for(const bad of [body({partNumber:'M'}),body({partNumber:'MX P93'}),body({partNumber:'x'.repeat(65)}),body({partNumber:42}),
    body({version:0}),body({version:'3'}),body({link:'http://ebay.com/itm/1'}),body({commandId:'nope'}),body({actor:'someone'})])
    assert.throws(()=>parsePartNumberRequest(bad));
});

test('part number badge highlights exactly the cards a person must act on',()=>{
  const card=(extra={})=>({part_number:null,part_number_status:null,part_number_source:null,manual_part_number:null,part_number_version:null,...extra});
  assert.deepEqual(partNumberBadge(card()),{label:'Без партійного',tone:'missing'});
  assert.deepEqual(partNumberBadge(card({part_number_status:'unknown'})),{label:'Без партійного',tone:'missing'});
  assert.equal(partNumberBadge(card({part_number_status:'ambiguous'})).tone,'missing');
  assert.deepEqual(partNumberBadge(card({part_number:'MXP93LL/A',part_number_status:'unverified',part_number_source:'listing_mpn'})),{label:'MXP93LL/A? · не перевірено',tone:'missing'});
  assert.deepEqual(partNumberBadge(card({part_number:'MXP63',part_number_status:'identified',part_number_source:'purchase'})),{label:'MXP63',tone:'known'});
  assert.deepEqual(partNumberBadge(card({part_number:'MXED3',part_number_status:'not_in_catalog',part_number_source:'mpn'})),{label:'MXED3 · немає в ERP',tone:'catalog'});
  // A manual value waits for the next preflight before the CRM confirms it.
  assert.deepEqual(partNumberBadge(card({part_number_status:'unknown',manual_part_number:'MXP93'})),{label:'✍️ MXP93 · чекає ERP',tone:'pending'});
  assert.deepEqual(partNumberBadge(card({part_number:'MXP93',part_number_status:'identified',part_number_source:'manual',manual_part_number:'MXP93LL/A'})),{label:'✍️ MXP93',tone:'known'});
  assert.deepEqual(partNumberBadge(card({part_number:'MXED3',part_number_status:'not_in_catalog',part_number_source:'manual',manual_part_number:'MXED3'})),{label:'✍️ MXED3 · немає в ERP',tone:'catalog'});
});


test('one queue has only new and processed cursors',()=>{
  assert.equal(parseBoardQuery(new URLSearchParams()).board,'notifications');
  const parsed=parseBoardQuery(new URLSearchParams({stage:'processed',processedAt:'2026-10-01T10:00:00Z',processedId:id}));
  assert.equal(parsed.filters.stage,'processed');assert.equal(parsed.cursors.processed.id,id);
  assert.equal(parseBoardQuery(new URLSearchParams({outcome:'purchase_cancelled'})).filters.outcome,'purchase_cancelled');
  for(const text of ['tab=review','stage=working','stage=done','outcome=would_hide','partNumber=invalid','newId='+id,'from=yesterday','search=1,or(id.gt.0)'])assert.throws(()=>parseBoardQuery(new URLSearchParams(text)));
  assert.equal(tabFilters(new URLSearchParams({'notifications.link':'abc',card:id}),'notifications').toString(),'tab=notifications&link=abc');
});
test('ERP badge distinguishes unknown quantity from zero',()=>{
  assert.equal(erpPurchaseBadge({erp_purchases:0}),null);
  assert.equal(erpPurchaseBadge({erp_purchases:2,erp_units:3,erp_unknown_quantities:1}),'ERP · 2 закуп. · 3 шт + невідома кількість');
});
test('tile facts read like the Telegram message and tolerate missing fields',()=>{
  assert.equal(listingFactsLabel({condition:'New',seller_name:'seller',feedback_score:'500',feedback_percentage:'99.9'}),'New · seller (500) 99.9%');
  assert.equal(listingFactsLabel({condition:'Open box'}),'Open box');
  assert.equal(listingFactsLabel({}),'');
  assert.equal(shortDateLabel('2026-10-13T11:05:00Z'),'13.10, 14:05');
});
test('margin badge matches the Telegram message, including its rounding',()=>{
  for(const [percent,badge] of [[24,'24%❤️‍🔥'],[20.6,'21%❤️‍🔥'],[20.5,'20%🔥'],[20,'20%🔥'],[15,'15%🔥'],[14.5,'14%•'],[0,'0%•'],[-10,'-10%•'],['19.1','19%🔥']])
    assert.equal(marginBadge({erp_margin_percent:percent,part_number_status:'identified'}),badge);
  assert.equal(marginNote({erp_margin_percent:20.5},undefined).text,'~маржа 20%');
  for(const status of ['unknown','ambiguous'])assert.equal(marginBadge({part_number_status:status}),'P/N•');
  assert.equal(marginBadge({part_number_status:'unknown',manual_part_number:'MXP93'}),null);
  for(const status of ['not_in_catalog','unverified','identified',null])assert.equal(marginBadge({part_number_status:status}),null);
  assert.equal(marginBadge({part_number_status:'identified',erp_margin_missing:'NO_PRICE'}),null);
});
test('catalog margin follows the current listing price and the CRM formula',()=>{
  const margin=(extra={})=>({salePriceUsd:204,checkedAt:'2026-12-16T22:30:00Z',part_number_status:'identified',manual_part_number:null,...extra});
  assert.deepEqual(listingMarginBadge(margin(),165),{text:'19%🔥',title:'Маржа від ціни продажу в CRM $204, станом на 17.12.2026'});
  assert.equal(listingMarginBadge(margin(),150).text,'26%❤️\u200d🔥');
  assert.equal(listingMarginBadge(margin(),224.4).text,'-10%•');
  assert.equal(listingMarginBadge(undefined,165),null);
  assert.equal(listingMarginBadge(margin({salePriceUsd:null}),165),null);
  assert.equal(listingMarginBadge(margin({salePriceUsd:null,part_number_status:'ambiguous'}),165).text,'P/N•');
  assert.equal(listingMarginBadge(margin({salePriceUsd:null,part_number_status:'not_in_catalog'}),165),null);
});
test('catalog threshold compares the shown percent at the current price',()=>{
  const margin=(minMargin,salePriceUsd=200)=>({salePriceUsd,checkedAt:null,part_number_status:'identified',manual_part_number:null,minMargin});
  for(const [minimum,total,below] of [[10,180,false],[10,181,false],[10,182,true],[10,150,false],[0,206,true],[0,200.8,false],[-5,206,false],[-5,212,true],[null,300,false],[undefined,300,false]])
    assert.equal(belowMinMargin(margin(minimum),total),below,`${minimum} / ${total}`);
  assert.equal(belowMinMargin(margin(10,null),300),false);
  assert.equal(belowMinMargin(undefined,300),false);
});
test('part number notice explains the margin, the threshold and a silent CRM',()=>{
  const margin=(extra={})=>({salePriceUsd:200,checkedAt:null,part_number_status:'identified',manual_part_number:'MXP63',minMargin:10,...extra});
  assert.equal(partNumberNotice(true,'checked',margin(),150),'Партійний збережено. Маржа 25%.');
  assert.match(partNumberNotice(true,'checked',margin(),192),/Маржа 4% — нижче порогу/);
  assert.match(partNumberNotice(true,'checked',margin({salePriceUsd:null}),150),/не має ціни/);
  assert.match(partNumberNotice(true,'checked',margin({salePriceUsd:null,part_number_status:'not_in_catalog'}),150),/номера немає/);
  assert.match(partNumberNotice(false,'checked',margin({salePriceUsd:null,part_number_status:'unknown'}),150),/^Ручний партійний прибрано\. ERP не визначила/);
  assert.match(partNumberNotice(true,'failed',margin(),150),/ERP не відповіла/);
  assert.match(partNumberNotice(true,'skipped',margin(),150),/наступним сповіщенням/);
  assert.equal(partNumberNotice(true,'checked',undefined,150),'Партійний збережено.');
});
test('only a known product without a base price links to the CRM price page',()=>{
  const card={erp_product_id:7,erp_margin_percent:null,erp_margin_missing:'NO_PRICE',condition_class:'OPENBOX'};
  assert.deepEqual(marginNote(card,'https://crm.example/'),
    {text:'маржа: немає ціни',href:'https://crm.example/catalog-prices?productId=7&conditionClass=OPENBOX'});
  assert.deepEqual(marginNote(card,undefined),{text:'маржа: немає ціни',href:null});
  assert.deepEqual(marginNote({...card,condition_class:null},'https://crm.example'),{text:'маржа: немає ціни',href:null});
  assert.deepEqual(marginNote({...card,erp_margin_percent:19.1,erp_margin_missing:null},'https://crm.example'),{text:'~маржа 19%',href:null});
  assert.equal(marginNote({},'https://crm.example'),null);
});
