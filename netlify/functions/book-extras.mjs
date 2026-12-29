import session from '../../lib/session.cjs';
import pg from 'pg';
import {getStore} from '@netlify/blobs';
import extras from '../../lib/book-extras.cjs';
import auth from '../../lib/rating-auth.cjs';
import books from '../../_data/books.json' with {type:'json'};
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
  const store=getStore({name:'club-extras',consistency:'strong'});
  if(request.method==='GET'&&url.searchParams.has('photo')){
   const hash=url.searchParams.get('photo');
   if(!/^[a-f0-9]{64}$/.test(hash))return new Response(null,{status:400,headers});
   const image=await store.get('portrait-'+hash,{type:'arrayBuffer'});
   if(!image)return new Response(null,{status:404,headers});
   return new Response(image,{headers:{...headers,'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff','Cache-Control':'public,max-age=86400,immutable'}})
  }
  const authenticate=session.withSession(auth.forRequest(context.ip,pg.Pool),headers,process.env.RATING_AUTH_PEPPER);
  const [status,data]=await extras.handle({request,store,authenticate,books,members});
  return Response.json(data,{status,headers});
 }catch{return Response.json({error:'Сервис временно недоступен'},{status:503,headers})}
}
