const test=require('node:test');
const assert=require('node:assert/strict');
const {summarize}=require('../stats.js');
const {meetings}=require('../_data/meetings.json');
const ratings=new Map(require('../_data/legacy-ratings.json').map(b=>[b.book_id,b.rating]));
const books=require('../_data/books.json').filter(b=>b.status==='discussed'&&!b.hidden_from_catalog).map(b=>({...b,rating:ratings.get(b.book_id)}));
test('Recap counts each book, past meeting and historical average once',()=>{
 const recap=summarize(books,meetings);
 assert.equal(recap.meetings,new Set(meetings.filter(m=>m.status==='past'&&m.book_ids.some(id=>books.some(b=>b.book_id===id))).map(m=>m.meeting_id)).size);
 const subset=books.filter(b=>/202[3-6]$/.test(b.catalog_date));
 const s=summarize(subset,meetings);
 assert.deepEqual([subset.length,s.rated.length,s.meetings,s.pages,s.minutes],[43,43,40,18770,33792]);
 assert.equal(s.rated[0].title,'Поющие в терновнике');
 const annual=summarize(books.filter(b=>b.catalog_date.endsWith('2026')),meetings);
 assert.equal(annual.rated.find(b=>b.title==='Задача трёх тел').rating,6.17);
 assert.equal(annual.average.toFixed(2),'5.89');
 assert.equal(annual.meetings,11)
});
test('Recap preserves archived books and omits unscored titles from the mean',()=>{
 const s=summarize([{book_id:'a',archived:true,rating:8},{book_id:'b',rating:null}],[{book_ids:['a','b'],status:'past'}]);
 assert.equal(s.average,8);
 assert.equal(s.meetings,1)
});
