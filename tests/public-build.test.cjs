const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {build}=require('../scripts/build-public.cjs');
const {publicRatings}=require('../lib/public-ratings.cjs');

test('legacy export excludes individual votes and private fields',()=>{
 const source={currentBookKey:'b',currentVotes:[{name:'fixture'}],archive:{a:{rating:7,votes:[{name:'fixture'}],private:'fixture'}}};
 assert.deepEqual(publicRatings(source),{currentBookKey:'b',currentVotes:[],archive:{a:{rating:7}}});
 assert.equal(source.archive.a.votes.length,1);
});
test('public directory contains only approved files and aggregate scores',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'club-build-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 build(dir);
 for(const name of fs.readdirSync(dir,{recursive:true})){
   assert.doesNotMatch(name,/private|rating-sources|id-registry|backup|\.env|\.sql|node_modules|^lib|^netlify|^admin/i);
 }
 const state=JSON.parse(fs.readFileSync(path.join(dir,'_data','ratings.json')));
 assert.deepEqual(state.currentVotes,[]);
 for(const row of Object.values(state.archive))assert.deepEqual(Object.keys(row),['rating']);
});
