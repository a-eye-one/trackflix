import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { checkCatalogAdmin } from "@/lib/admin-guard";
import { auth } from "@/auth";
import { DEFAULT_SETTINGS, validateSettings, criteriaText } from "@/lib/catalog-settings";
export const dynamic="force-dynamic";
async function current(){
  const row=await prisma.catalogSettings.upsert({where:{id:1},update:{},create:{id:1,...DEFAULT_SETTINGS}});
  const settings={...row,updatedAt:row.updatedAt.toISOString()};
  return {settings,criteria:criteriaText(settings)};
}
export async function GET(req:Request){
  const {ok}=await checkCatalogAdmin(req);
  if(!ok)return NextResponse.json({error:"Admins only"},{status:403});
  return NextResponse.json({ok:true,...await current()});
}
export async function PUT(req:Request){
  const {ok,userId}=await checkCatalogAdmin(req);
  if(!ok)return NextResponse.json({error:"Admins only"},{status:403});
  let body:unknown; try{body=await req.json();}catch{return NextResponse.json({error:"Invalid JSON"},{status:400});}
  const parsed=validateSettings((body as {settings?:unknown})?.settings??body);
  if(!parsed.ok)return NextResponse.json({error:parsed.error},{status:400});
  const session=userId?await auth():null;
  const updatedBy=session?.user?.email??"catalog-token";
  const row=await prisma.catalogSettings.upsert({where:{id:1},
    update:{...parsed.value,updatedBy},create:{id:1,...parsed.value,updatedBy}});
  const settings={...row,updatedAt:row.updatedAt.toISOString()};
  return NextResponse.json({ok:true,settings,criteria:criteriaText(settings)});
}
