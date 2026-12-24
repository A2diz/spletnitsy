// Offline release review, never print the value of a suspected credential.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const files=[];
function collect(dir){
 for(const f of fs.readdirSync(dir,{withFileTypes:true})){
  if(f.isSymbolicLink()||['.git','node_modules'].includes(f.name))continue;
  const name=path.join(dir,f.name);
  if(f.isDirectory())collect(name);
  else if(f.name!=='.env'&&!/\.(?:png|webp|jpe?g|woff2)$/i.test(name))files.push(name);
 }
}
collect(root);
const patterns=[/sb_secret_[\w-]{8,}/,/-----BEGIN [\w ]*PRIVATE KEY-----/,/gh[pousr]_[\w]{24,}/,/github_pat_[\w]{20,}/,/postgres(?:ql)?:\/\/[^\s/]+:[^\s]+@/,/\b\d{7,14}:[A-Za-z0-9_-]{30,}\b/,/\$2[aby]\$\d{2}\$[.\w/]{53}/,/eyJ[\w-]+\.eyJ[\w-]+\.[\w-]{20,}/];
let found=0;
for(const name of files){
 const body=fs.readFileSync(name,'utf8');
 if(patterns.some(p=>p.test(body))){
   console.error('Review credential match in',path.relative(root,name));found++;
 }
}
console.log(files.length,'text files scanned;',found,'potential secret matches');
if(found)process.exitCode=1;
