"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Brand from "@/components/Brand";
import { ALL_SERVICES, DEFAULT_SETTINGS, type CatalogSettings } from "@/lib/catalog-settings";
const LABELS:Record<string,string>={netflix:"Netflix",prime:"Prime Video",max:"HBO Max",apple:"Apple TV+",disney:"Disney+",starz:"Starz"};
type AdminUser={id:string;email:string|null;name:string|null;image:string|null;createdAt:string;marks:number;reviews:number;isAdmin:boolean};
export default function AdminSettings({email}:{email:string}){
  const [s,setS]=useState<CatalogSettings>(DEFAULT_SETTINGS);
  const [criteria,setCriteria]=useState(""); const [status,setStatus]=useState("Loading…");
  const [saving,setSaving]=useState(false);
  const [tab,setTab]=useState<"criteria"|"users">("criteria");
  const [users,setUsers]=useState<AdminUser[]|null>(null); const [usersStatus,setUsersStatus]=useState("");
  const [headerVisible,setHeaderVisible]=useState(true);
  const [tabsVisible,setTabsVisible]=useState(true);
  const scrollTracker=useRef({lastY:0,headerAccum:0,tabsAccum:0,showY:0});
  useEffect(()=>{
    const onScroll=()=>{
      const y=window.scrollY; const tr=scrollTracker.current; const delta=y-tr.lastY; tr.lastY=y;
      if(y<=8){setHeaderVisible(true); setTabsVisible(true); tr.headerAccum=0; tr.tabsAccum=0; tr.showY=y; return;}
      if(delta===0)return;
      tr.headerAccum=Math.sign(delta)===Math.sign(tr.headerAccum)?tr.headerAccum+delta:delta;
      tr.tabsAccum=Math.sign(delta)===Math.sign(tr.tabsAccum)?tr.tabsAccum+delta:delta;
      // Header: hide scrolling down, show scrolling up.
      if(y>80&&y>tr.showY+120&&tr.headerAccum>28){setHeaderVisible(false); tr.headerAccum=0;}
      else if(tr.headerAccum<-12){setHeaderVisible(true); tr.showY=y; tr.headerAccum=0;}
      // Bottom tabs: opposite — hide scrolling up, show scrolling down.
      if(tr.tabsAccum<-28){setTabsVisible(false); tr.tabsAccum=0;}
      else if(tr.tabsAccum>12){setTabsVisible(true); tr.tabsAccum=0;}
    };
    window.addEventListener("scroll",onScroll,{passive:true});
    return ()=>window.removeEventListener("scroll",onScroll);
  },[]);
  useEffect(()=>{if(tab!=="users"||users)return; setUsersStatus("Loading…"); fetch("/api/admin/users",{cache:"no-store"}).then(async r=>{const d=await r.json(); if(!r.ok)throw new Error(d.error||"Failed"); setUsers(d.users); setUsersStatus("");}).catch(e=>setUsersStatus(e.message));},[tab,users]);
  useEffect(()=>{fetch("/api/admin/settings",{cache:"no-store"}).then(async r=>{
    const d=await r.json(); if(!r.ok)throw new Error(d.error||"Failed");
    setS(d.settings); setCriteria(d.criteria); setStatus("");
  }).catch(e=>setStatus(e.message));},[]);
  const set=(k:keyof CatalogSettings,v:number|boolean|string[]|null)=>setS(prev=>({...prev,[k]:v}));
  async function save(){
    setSaving(true); setStatus("");
    try{
      const r=await fetch("/api/admin/settings",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({settings:s})});
      const d=await r.json(); if(!r.ok)throw new Error(d.error||"Save failed");
      setS(d.settings); setCriteria(d.criteria); setStatus("Saved ✓ Refresh job will use these criteria.");
    }catch(e){setStatus(e instanceof Error?e.message:"Save failed");}
    finally{setSaving(false);}
  }
  const slider=(label:string,k:"minRottenTomatoes"|"minMetacritic"|"minImdb"|"requireSignals",min:number,max:number,step:number,suffix="")=>(
    <label className="admin-field"><span>{label} <strong>{s[k]}{suffix}</strong></span>
      <span className="admin-row">
        <input type="range" min={min} max={max} step={step} value={s[k]} onChange={e=>set(k,Number(e.target.value))}/>
        <input type="number" min={min} max={max} step={step} value={s[k]} onChange={e=>set(k,Number(e.target.value))}/>
      </span></label>);
  return <main className="admin-shell">
    <header className={headerVisible?"admin-head":"admin-head admin-head-hidden"}>
      <Brand suffix="ADMIN" tagline="SERIES ADDITION CRITERIA"/>
      <Link className="admin-back" href="/">← Back to app</Link>
    </header>
    <nav className={tabsVisible?"admin-tabs":"admin-tabs admin-tabs-hidden"}><button className={tab==="criteria"?"admin-tab on":"admin-tab"} onClick={()=>setTab("criteria")}>Criteria</button><button className={tab==="users"?"admin-tab on":"admin-tab"} onClick={()=>setTab("users")}>Users{users?` (${users.length})`:""}</button></nav>
    {tab==="users"?<section className="admin-card">{usersStatus&&<p className="admin-status">{usersStatus}</p>}{users&&users.map(u=><div className="admin-user" key={u.id}>{u.image?<img src={u.image} alt="" width={36} height={36}/>:<span className="admin-user-fallback">{(u.name||u.email||"?")[0].toUpperCase()}</span>}<span className="admin-user-main"><strong>{u.name||"—"}{u.isAdmin?" · admin":""}</strong><small>{u.email}</small></span><span className="admin-user-meta">{u.marks} marks · {u.reviews} reviews<br/>joined {new Date(u.createdAt).toLocaleDateString()}</span></div>)}</section>:<>
    <p className="admin-sub">Signed in as {email}. A series must clear the required number of rating signals to be added by refresh.</p>
    <section className="admin-card">
      {slider("Rotten Tomatoes at least","minRottenTomatoes",0,100,1,"%")}
      {slider("Metacritic at least","minMetacritic",0,100,1)}
      {slider("IMDb at least","minImdb",0,10,0.1)}
      <label className="admin-field"><span>IMDb votes at least</span>
        <input type="number" min={0} step={1000} value={s.minImdbVotes} onChange={e=>set("minImdbVotes",Number(e.target.value))}/></label>
      {slider("Signals required (of RT / Metacritic / IMDb / awards)","requireSignals",1,4,1)}
      <label className="admin-field"><span>Produced in year or later (empty = any)</span>
        <input type="number" min={1900} max={2100} value={s.minYear??""} placeholder="Any"
          onChange={e=>set("minYear",e.target.value===""?null:Number(e.target.value))}/></label>
      <fieldset className="admin-field"><legend>Enabled services</legend>
        <div className="admin-services">{ALL_SERVICES.map(svc=>(
          <label key={svc} className="admin-toggle">
            <input type="checkbox" checked={s.enabledServices.includes(svc)}
              onChange={e=>set("enabledServices",e.target.checked?[...s.enabledServices,svc]:s.enabledServices.filter(x=>x!==svc))}/>
            {LABELS[svc]}</label>))}</div></fieldset>
      <label className="admin-toggle admin-field">
        <input type="checkbox" checked={s.includeAnimation} onChange={e=>set("includeAnimation",e.target.checked)}/>
        Include acclaimed animation</label>
      {criteria&&<p className="admin-criteria">{criteria}</p>}
      {s.updatedAt&&<p className="admin-sub">Last updated {new Date(s.updatedAt).toLocaleString()}{s.updatedBy?` by ${s.updatedBy}`:""}</p>}
      <button className="admin-save" onClick={save} disabled={saving}>{saving?"Saving…":"Save criteria"}</button>
      {status&&<p className="admin-status" role="status">{status}</p>}
    </section></>}
  </main>;
}
