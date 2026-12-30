import session from '../../lib/session.cjs';
import pg from 'pg';
import {getStore} from '@netlify/blobs';
import reading from '../../lib/reading.cjs';
import auth from '../../lib/rating-auth.cjs';
import members from '../../_data/members.json' with {type:'json'};

const site='https://bkspletnitsy.netlify.app';
export default async function handler(request,context){
 const url=new URL(request.url);
 const origin=request.headers.get('origin');
 const headers={'Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type'};
 if(origin===site||origin==='https://a2diz.github.io')headers['Access-Control-Allow-Origin']=origin;
 else if(request.method!=='GET')return new Response(null,{status:403});
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 try{
  if(url.origin!==site||process.env.SITE_NAME!=='bkspletnitsy')throw Error();
  const store=getStore({name:'club-reading',consistency:'strong'});
  const authenticate=session.withSession(auth.forRequest(context.ip,pg.Pool),headers,process.env.RATING_AUTH_PEPPER);
  const [status,data]=await reading.handle({request,store,scoreStore:getStore({name:'club-scores',consistency:'strong'}),authenticate,members,tasks:JSON.parse(process.env.CLUB_MONTHLY_TASKS||'[]')});
  return Response.json(data,{status,headers});
 }catch{return Response.json({error:'Сервис временно недоступен'},{status:503,headers})}
}
