import pg from 'pg';
import login from '../../lib/login.cjs';
import auth from '../../lib/rating-auth.cjs';
import members from '../../_data/members.json' with {type:'json'};

export default async function handler(request,context){
 const site='https://bkspletnitsy.netlify.app';
 const origin=request.headers.get('origin');
 if(![site,'https://a2diz.github.io'].includes(origin)||new URL(request.url).origin!==site||process.env.SITE_NAME!=='bkspletnitsy')return new Response(null,{status:403});
 const headers={'Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type'};
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(request.method!=='POST'||request.headers.get('content-type')!=='application/json')return new Response(null,{status:400,headers});
 try{
  const body=await request.text();
  const status=body.length>256?400:await login(body,members,auth.forRequest(context.ip,pg.Pool),headers,process.env.RATING_AUTH_PEPPER);
  return new Response(null,{status,headers})
 }catch{return new Response(null,{status:503,headers})}
}
