function connection(raw){
 const url=new URL(raw);
 if(!['postgres:','postgresql:'].includes(url.protocol)||url.search)throw Error('Use a plain PostgreSQL URI without options');
 return {connectionString:raw,ssl:{rejectUnauthorized:true,...(process.env.CLUB_DB_CA?{ca:process.env.CLUB_DB_CA.replaceAll('\\n','\n')}:{})},connectionTimeoutMillis:5000};
}
module.exports={connection};
