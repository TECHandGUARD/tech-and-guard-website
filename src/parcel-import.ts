import {parseCSV} from './store-import.ts';

export const salesChannels=['Tech & Guard','Makro','Takealot','Amazon'];
const columns=['channel','order_ref','supplier','parcel_ref','sku','quantity'];
export const parcelTemplate=columns.join(',')+'\r\n';
type ParcelDraft={channel:string;order_ref:string;supplier:string;parcel_ref:string;lines:{sku:string;quantity:number}[]};

export function previewParcels(text:string,skus:Set<string>):ParcelDraft[]{
 const [header,...rows]=parseCSV(text);
 const names=header.map(h=>h.trim().toLowerCase());
 if(names.length!==columns.length||columns.some(c=>!names.includes(c)))throw new Error('Use the six columns in the Tech & Guard parcel template.');
 if(!rows.length||rows.length>1000)throw new Error('Include between 1 and 1,000 SKU lines.');
 const indexes=columns.map(c=>names.indexOf(c));
 const parcels=new Map<string,ParcelDraft>();
 rows.forEach((row,i)=>{
  const where='Row '+(i+2)+': ';
  if(row.length!==columns.length)throw new Error(where+'the number of columns differs from the header.');
  const [sale,order_ref,supplier,parcel_ref,sku,quantity]=indexes.map(index=>row[index].trim());
  const channel=salesChannels.find(c=>c.toLowerCase()===sale.toLowerCase());
  if(!channel)throw new Error(where+'choose '+salesChannels.join(', ')+'.');
  if([order_ref,supplier,parcel_ref].some(v=>!v||v.length>120))throw new Error(where+'order reference, supplier and parcel reference must each contain 1–120 characters.');
  if(!skus.has(sku))throw new Error(where+'unknown catalogue SKU '+sku+'.');
  if(!/^[1-9][0-9]{0,5}$/.test(quantity))throw new Error(where+'quantity must be a whole number between 1 and 999999.');
  const key=JSON.stringify([channel,order_ref,supplier,parcel_ref].map(v=>v.toLowerCase()));
  const parcel=parcels.get(key)??{channel,order_ref,supplier,parcel_ref,lines:[]};
  if(parcel.lines.some(l=>l.sku===sku))throw new Error(where+'combine repeated SKU quantities on one line per parcel.');
  if(parcel.lines.length>=100)throw new Error(where+'each parcel supports up to 100 SKUs.');
  parcel.lines.push({sku,quantity:Number(quantity)});
  parcels.set(key,parcel);
  if(parcels.size>50)throw new Error('Import up to 50 parcels at a time.');
 });
 return Array.from(parcels.values());
}
