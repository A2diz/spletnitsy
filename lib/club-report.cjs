// Server-only helper. Call only from an approved, trusted reporting process.
// The single SQL parameter contains published totals, never raw votes.
async function clubReport(db,year=null,totals=require('../_data/legacy-ratings.json')){
  if(year!==null && !Number.isInteger(year))throw TypeError('Expected integer year');
  const data=totals.map(({book_id,rating})=>({book_id,rating}));
  const {rows}=await db.query('select club_private.wrapped($1::jsonb,$2::integer) as report',[JSON.stringify(data),year]);
  return rows[0].report;
}
module.exports={clubReport};
