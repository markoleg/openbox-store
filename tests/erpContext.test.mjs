import {test} from 'node:test';
import assert from 'node:assert/strict';
import {erpContextRequest,listingMpn,partNumberState} from '../lib/erpContext.ts';
import {partNumberBadge} from '../lib/reviewBoards.ts';

const listing={link:'https://www.ebay.com/itm/960239479853',title:'Apple AirPods Pro 3',totalUsd:'169.99',condition:'1000',mpn:null,aspects:null};
const none={product:null,match:'NONE',unmatchedPartNumber:null};

test('the CRM request carries the notification facts and the manual number only when it is set',()=>{
  assert.deepEqual(erpContextRequest(listing,'MFHP4'),{ebayItemId:'960239479853',title:'Apple AirPods Pro 3',mpn:null,
    conditionClass:'NEW',totalUsd:169.99,partNumber:'MFHP4'});
  assert.equal('partNumber' in erpContextRequest(listing,null),false);
  assert.equal(erpContextRequest({...listing,condition:'1500'},null).conditionClass,'OPENBOX');
  assert.equal(erpContextRequest({...listing,title:'x'.repeat(600)},null).title.length,500);
});
test('a listing the CRM cannot price is not sent',()=>{
  for(const broken of [{condition:'3000'},{condition:null},{title:null},{totalUsd:null},{totalUsd:'free'},{totalUsd:'-1'},{link:'https://www.ebay.com/sch/1'}])
    assert.equal(erpContextRequest({...listing,...broken},'MFHP4'),null);
});
test('the MPN is the top-level field, then the MPN aspect',()=>{
  const aspects=[{name:'Brand',value:'Apple'},{name:'MPN',value:'MXP93LL/A'}];
  assert.equal(listingMpn({mpn:'MFHP4',aspects}),'MFHP4');
  assert.equal(listingMpn({mpn:null,aspects}),'MXP93LL/A');
  assert.equal(listingMpn({mpn:null,aspects:null}),null);
});
test('every CRM answer to a manual number ends the waiting badge',()=>{
  const badge=context=>{
    const state=partNumberState(context,null,'MFHP4');
    return partNumberBadge({part_number:state.part_number,part_number_status:state.status,part_number_source:state.source,manual_part_number:'MFHP4',part_number_version:2}).label;
  };
  assert.equal(badge({product:{id:7,modelNumber:'MFHP4'},match:'MANUAL',unmatchedPartNumber:null}),'✍️ MFHP4');
  assert.equal(badge({...none,unmatchedPartNumber:'MFHP4'}),'✍️ MFHP4 · немає в ERP');
  assert.equal(badge({...none,match:'AMBIGUOUS'}),'✍️ MFHP4 · ERP не визначила');
});
test('after the manual number is cleared the answer is the CRM reading of the listing',()=>{
  assert.deepEqual(partNumberState({product:{id:7,modelNumber:'MXP93'},match:'TITLE'},null,null),
    {part_number:'MXP93',status:'identified',source:'title',crm_product_id:7});
  assert.equal(partNumberState({...none,unmatchedPartNumber:'MXP93'},'MXP93LL/A',null).source,'mpn');
  assert.equal(partNumberState({...none,unmatchedPartNumber:'MXP93'},null,null).source,'title');
  assert.deepEqual(partNumberState(none,null,null),{part_number:null,status:'unknown',source:null,crm_product_id:null});
});
