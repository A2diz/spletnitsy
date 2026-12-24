const base='https://odgwuicgiaqmyanwvikp.supabase.co';
async function main(){
 const apikey=process.env.SUPABASE_PUBLISHABLE_KEY;
 if(new URL(process.env.SUPABASE_URL).origin!==base||!apikey?.startsWith('sb_publishable_'))throw Error();
 for(const [schema,path] of [['public','rpc/club_book_averages'],['public','rpc/club_challenge_progress'],['public','rpc/club_task_counts'],['club','members'],['club','reading_records'],['club_private','member_credentials'],['club_private','rating_corrections']]){
  const res=await fetch(base+'/rest/v1/'+path+'?limit=0',{headers:{apikey,'Accept-Profile':schema},redirect:'error',signal:AbortSignal.timeout(12000)});
  const body=await res.json();
  const ok=schema==='public'?res.ok&&Array.isArray(body):[401,403,406].includes(res.status)&&['PGRST106','42501'].includes(body.code);
  console.log(schema,path,res.status,ok?'OK':'CHECK',/^(PGRST106|42501)$/.test(body.code)?body.code:'');
  if(!ok)process.exitCode=1;
 }
}
main().catch(e=>{console.error('Data API unavailable',e.cause?.code||'check config');process.exitCode=1});
