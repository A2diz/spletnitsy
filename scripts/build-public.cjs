const fs=require('node:fs'),path=require('node:path');
const {publicRatings}=require('../lib/public-ratings.cjs');
const root=path.resolve(__dirname,'..');
function build(out){
 fs.mkdirSync(out,{recursive:true});
 if(fs.lstatSync(out).isSymbolicLink()||fs.readdirSync(out).length)throw Error('Expected an empty build folder');
 function copy(rel){
   const src=path.join(root,rel),dst=path.join(out,rel);
   const info=fs.lstatSync(src);
   if(rel.startsWith('images/fonts/')){
     const name=path.basename(rel);
     if(!/^(manrope|marck-script)-(latin|cyrillic)\.woff2$/.test(name) &&
        !['OFL.txt','manrope-OFL.txt'].includes(name))return;
     if(!info.isFile())throw Error('Invalid font asset');
     fs.copyFileSync(src,dst);
     return;
   }
   if(info.isSymbolicLink())throw Error('Symlink in public files');
   if(info.isDirectory()){
     fs.mkdirSync(dst);
     for(const name of fs.readdirSync(src))copy(path.join(rel,name));
   }else if(!rel.startsWith('images/')||/\.(?:gif|png|jpe?g|woff2|webp|avif)$/i.test(rel))fs.copyFileSync(src,dst);
 }
 for(const name of ['index.html','quotes.js','books.html','history.html','challenges.html','reading.js','reading.css','bingo.html','stats.html','stats.js','stats.css','alphabet.html','extras.js','songs.js','challenge.js','challenge.css','club.css','theme.css','club.js','menu.js','content.js','history.js','images'])copy(name);
 fs.mkdirSync(path.join(out,'_data'));
 for(const name of ['current_book','books','members','meetings','legacy-ratings','challenges','challenge-tasks','recommendations'])copy('_data/'+name+'.json');
 const source=path.join(root,'_data/ratings.json');
 const state=fs.existsSync(source)&&fs.statSync(source).isFile()?JSON.parse(fs.readFileSync(source,'utf8')):{currentBookKey:''};
 fs.writeFileSync(path.join(out,'_data/ratings.json'),JSON.stringify(publicRatings(state)));
}
if(require.main===module){
 const out=path.join(root,'dist');
 const staging=fs.mkdtempSync(path.join(root,'.build-'));
 try{
   build(staging);
   // Only replace the generated, ignored output folder.
   if(fs.existsSync(out)){
     if(fs.lstatSync(out).isSymbolicLink()||!fs.existsSync(path.join(out,'_data/ratings.json')))throw Error('Unexpected dist folder');
     fs.rmSync(out,{recursive:true});
   }
   fs.renameSync(staging,out);
 }finally{if(fs.existsSync(staging))fs.rmSync(staging,{recursive:true})}
}
module.exports={build};
