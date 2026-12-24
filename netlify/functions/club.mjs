import pg from 'pg';
import handler from '../../lib/club-gateway.cjs';
import config from '../../lib/db-config.cjs';

let pool;
export default async function club(request,context) {
  if(process.env.CLUB_GATEWAY_ENABLED!=='true') return handler.reply(404);
  try {
    pool ??= new pg.Pool({...config.connection(process.env.CLUB_GATEWAY_DATABASE_URL),max:2,idleTimeoutMillis:10000});
    return await handler.gateway(request,context,pool,process.env.CLUB_PASSWORD_PEPPER);
  } catch {
    return handler.reply(503);
  }
}
