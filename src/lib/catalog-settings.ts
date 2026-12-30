export const ALL_SERVICES = ["netflix","prime","max","apple","disney","starz"] as const;
export type Service = typeof ALL_SERVICES[number];
export interface CatalogSettings {
  minRottenTomatoes:number; minMetacritic:number; minImdb:number; minImdbVotes:number;
  requireSignals:number; minYear:number|null; enabledServices:string[]; includeAnimation:boolean;
  updatedAt?:string; updatedBy?:string|null;
}
export const DEFAULT_SETTINGS: CatalogSettings = {
  minRottenTomatoes:85, minMetacritic:75, minImdb:7.8, minImdbVotes:10000,
  requireSignals:2, minYear:2000, enabledServices:[...ALL_SERVICES], includeAnimation:true,
};
export function validateSettings(input:unknown): {ok:true;value:CatalogSettings}|{ok:false;error:string} {
  if (!input || typeof input!=="object") return {ok:false,error:"Invalid settings"};
  const x=input as Record<string,unknown>;
  const num=(k:string)=>typeof x[k]==="number"&&Number.isFinite(x[k])?x[k] as number:NaN;
  const v:CatalogSettings={
    minRottenTomatoes:num("minRottenTomatoes"), minMetacritic:num("minMetacritic"),
    minImdb:num("minImdb"), minImdbVotes:num("minImdbVotes"), requireSignals:num("requireSignals"),
    minYear:x.minYear===null?null:num("minYear"),
    enabledServices:Array.isArray(x.enabledServices)?x.enabledServices.filter((s):s is string=>typeof s==="string"):[ ],
    includeAnimation:x.includeAnimation===true,
  };
  const intRange=(n:number,a:number,b:number)=>Number.isInteger(n)&&n>=a&&n<=b;
  if(!intRange(v.minRottenTomatoes,0,100))return{ok:false,error:"Rotten Tomatoes must be 0-100"};
  if(!intRange(v.minMetacritic,0,100))return{ok:false,error:"Metacritic must be 0-100"};
  if(!(v.minImdb>=0&&v.minImdb<=10))return{ok:false,error:"IMDb must be 0-10"};
  if(!intRange(v.minImdbVotes,0,10000000))return{ok:false,error:"IMDb votes out of range"};
  if(!intRange(v.requireSignals,1,4))return{ok:false,error:"Signals required must be 1-4"};
  if(v.minYear!==null&&!intRange(v.minYear,1900,2100))return{ok:false,error:"Minimum year must be 1900-2100 or empty"};
  v.enabledServices=[...new Set(v.enabledServices)];
  if(v.enabledServices.length===0||v.enabledServices.some(s=>!(ALL_SERVICES as readonly string[]).includes(s)))
    return{ok:false,error:"Enable at least one known service"};
  return{ok:true,value:v};
}
export function criteriaText(s:CatalogSettings):string{
  return `Add a series only if available on ${s.enabledServices.join(", ")}${s.minYear?`, produced in ${s.minYear} or later`:""}${s.includeAnimation?", acclaimed animation included":", animation excluded"}, and it clears at least ${s.requireSignals} of: Rotten Tomatoes >= ${s.minRottenTomatoes}%, Metacritic >= ${s.minMetacritic}, IMDb >= ${s.minImdb} with >= ${s.minImdbVotes} votes, major award/nomination or strong critics' year-end lists. Never remove series; never touch user marks/reviews.`;
}
