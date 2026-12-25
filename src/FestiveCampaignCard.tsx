import {useEffect, useState} from 'react';
import './festive-campaign.css';
const path='/festive-2027/index.html';
const asset='/festive-2027/assets/';
export function FestiveWelcome() {
  // The homepage-only welcome expires at 19:00 SAST on 26 December 2026.
  const deadline=Date.parse('2026-12-26T19:00:00+02:00');
  const [visible,setVisible]=useState(()=>Date.now()<deadline);
  useEffect(()=>{
    const check=()=>setVisible(Date.now()<deadline);
    check();
    const remaining=deadline-Date.now();
    const timer=remaining>0?window.setTimeout(check,remaining):undefined;
    window.addEventListener('focus',check);
    document.addEventListener('visibilitychange',check);
    return ()=>{if(timer!==undefined)window.clearTimeout(timer);window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check);};
  },[deadline]);
  if(!visible)return null;
  return <aside className="festive-welcome container" aria-label="Festive gift"><span>🎁 Your free 2027 digital starter kits are here.</span><a href={path}>Open your gift →</a></aside>;
}
export function FestiveCampaignCard(){
  return <article className="festive-campaign-card" aria-labelledby="festive-title"><video controls playsInline preload="none" poster={asset+'tech-guard-poster.jpg'} aria-label="Your 2027 Digital Gift campaign film"><source src={asset+'Tech_and_Guard_Your_2027_Digital_Gift.mp4'} type="video/mp4"/><track kind="captions" src={asset+'Tech_and_Guard_Christmas_Narration.vtt'} srcLang="en" label="English"/></video><div><p className="festive-kicker">Festive campaign · free digital gift</p><h2 id="festive-title">Your 2027 starts here.</h2><p>Make January count. Find your free business-readiness checklist and our SmartBridge FET learning and career starter kit. No purchase or sign-up required.</p><a href={path}>Watch both films and get your gift →</a></div></article>;
}
