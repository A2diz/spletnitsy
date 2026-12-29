import session from '../../lib/session.cjs';
import pg from 'pg';
import {getStore} from '@netlify/blobs';
import storeApi from '../../lib/rating-store.cjs';
import auth from '../../lib/rating-auth.cjs';
import books from '../../_data/books.json' with {type:'json'};
import meetings from '../../_data/meetings.json' with {type:'json'};
const current=books.filter(b=>b.status==='current');
const id=current.length===1 ? current[0].book_id : null;
const dates=meetings.meetings.filter(m=>m.status!=='cancelled'&&m.book_ids.includes(id));
const meeting=dates.length===1?dates[0]:null;
const book={id,status:id?'current':null,date:meeting?.date,precision:meeting?.precision};
export default async function scores(request,context){
 const origin=request.headers.get('origin');
 const allowed=['https://a2diz.github.io','https://bkspletnitsy.netlify.app','http://127.0.0.1:4173','http://localhost:4173'];
 const headers={'Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type'};
 if(origin && allowed.includes(origin))headers['Access-Control-Allow-Origin']=origin;
 else if(request.method!=='GET')return new Response(null,{status:403});
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(new URL(request.url).search)return new Response(null,{status:400,headers});
 try{
   const store=getStore({name:'club-scores',consistency:'strong'});
   // CONTEXT is a build variable. Only the canonical site may use production-scoped RATING_AUTH_* credentials.
   const production = process.env.SITE_NAME === 'bkspletnitsy'
     && new URL(request.url).origin === 'https://bkspletnitsy.netlify.app';
   const authenticate=production ? session.withSession(auth.forRequest(context.ip,pg.Pool),headers,process.env.RATING_AUTH_PEPPER) : null;
   const [status,data]=await storeApi.handle({request,store,authenticate,book});
   return Response.json(data??{ok:false},{status,headers});
 }catch{return Response.json({ok:false},{status:503,headers})}
}
