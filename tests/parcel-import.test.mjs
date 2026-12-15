import test from 'node:test';
import assert from 'node:assert/strict';
import {previewParcels,parcelTemplate} from '../src/parcel-import.ts';
const skus=new Set(['A','B']);
const parse=rows=>previewParcels(parcelTemplate+rows.join('\n'),skus);
test('groups lines by parcel and keeps external references distinct across channels',()=>{
 const parcels=parse(['takealot,001,Syntech,P1,A,2','Takealot,001,syntech,p1,B,3','Makro,001,Syntech,P1,A,4']);
 assert.equal(parcels.length,2);
 assert.equal(parcels[0].order_ref,'001');
 assert.deepEqual(parcels[0].lines,[{sku:'A',quantity:2},{sku:'B',quantity:3}]);
});
test('rejects invalid rows and duplicate lines before submission',()=>{
 for(const row of ['Amazon,1,S,P,B,0','Amazon,1,S,P,C,1','Auction,1,S,P,A,1','Amazon,1,S,,A,1'])
  assert.throws(()=>parse([row]),/Row 2/);
 assert.throws(()=>parse(Array(2).fill('Amazon,1,S,P,A,1')),/Row 3/);
 assert.throws(()=>parse(Array.from({length:51},(_,i)=>'Amazon,'+i+',S,P,A,1')),/50 parcels/);
 assert.throws(()=>parse([]),/1,000/);
});
