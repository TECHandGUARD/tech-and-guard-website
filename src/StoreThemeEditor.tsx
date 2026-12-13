import {useEffect, useState} from 'react';
import {storeRequest} from './store-api';
import {bannerStyle, defaultBanner, type Banner} from './ThemeBanner';

type Revision = Banner & {revision:number; published:boolean};

export function StoreThemeEditor() {
 const [history,setHistory] = useState<Revision[]>([]);
 const [draft,setDraft] = useState<Banner>(defaultBanner);
 const [width,setWidth] = useState('100%');
 const [ready,setReady] = useState(false);
 const [busy,setBusy] = useState(false);
 const [message,setMessage] = useState('');
 useEffect(() => {
  const controller = new AbortController();
  storeRequest('/rest/v1/rpc/corporate_theme_history',{signal:controller.signal})
   .then(result => {
    if(!Array.isArray(result)) throw new Error("Invalid theme history");
    const rows:Revision[] = result;
    if(controller.signal.aborted) return;
    setHistory(rows);
    setDraft(rows[0] || defaultBanner);
    setReady(true);
   }).catch(() => {if(!controller.signal.aborted) setMessage('Theme history could not be loaded. Reopen the editor to retry.');});
  return () => controller.abort();
 },[]);
 async function save(published:boolean) {
  if(busy || !ready || !draft.headline.trim()) return;
  setBusy(true);
  try {
   const headline = draft.headline.trim();
   const revision = await storeRequest('/rest/v1/rpc/corporate_save_theme',{
    method:'POST',body:JSON.stringify({expected:history[0]?.revision || 0,title:headline,colour:draft.palette,publish:published})
   });
   if(typeof revision !== "number") throw new Error("Invalid revision");
   setHistory([{...draft,headline,revision,published},...history].slice(0,50));
   setMessage(published ? 'Store banner published.' : 'Private draft saved.');
  } catch {setMessage('Save could not be confirmed. Reopen the editor to check the latest revision.');}
  finally {setBusy(false);}
 }
 return <section className="store-panel"><h2>Edit store banner</h2>
  <fieldset disabled={!ready || busy}>
   <label>Headline<input maxLength={90} value={draft.headline} onChange={e=>setDraft({...draft,headline:e.target.value})}/></label>
   <label>Colour scheme<select value={draft.palette} onChange={e=>setDraft({...draft,palette:e.target.value as Banner['palette']})}>
    <option value="classic">Classic</option><option value="midnight">Midnight</option>
   </select></label>
   <label>Preview width<select value={width} onChange={e=>setWidth(e.target.value)}>
    <option value="100%">Desktop</option><option value="375px">Mobile</option>
   </select></label>
   <div aria-label="Banner preview" style={{width,maxWidth:'100%',padding:'1rem',overflowWrap:'anywhere',...bannerStyle(draft.palette)}}>
    <small>TECH &amp; GUARD STORE</small><h2>{draft.headline}</h2>
   </div>
   <div className="actions"><button disabled={!draft.headline.trim()} onClick={()=>save(false)}>Save draft</button>
    <button disabled={!draft.headline.trim()} onClick={()=>save(true)}>Publish banner</button></div>
   {history.length>0 && <label>Load a saved version<select value="" onChange={e=>{
    const previous=history.find(row=>row.revision===Number(e.target.value));
    if(previous) setDraft(previous);
   }}><option value="">Choose a revision</option>{history.map(row=><option key={row.revision} value={row.revision}>
    {row.revision} · {row.published?'Published':'Draft'} · {row.headline}
   </option>)}</select></label>}
  </fieldset><p role="status">{message}</p>
 </section>;
}
