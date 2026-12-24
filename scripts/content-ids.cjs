const fs = require('node:fs');
const {randomUUID} = require('node:crypto');
const file = require('node:path').join(__dirname,'../_data/id-registry.json');
const registry = require(file);
const [action,type,id] = process.argv.slice(2);
if (!['book','member','meeting','challenge','task','recommendation'].includes(type)) throw Error('Unknown entity');
if (action === 'reserve') {
  let key;
  do { key=randomUUID(); } while (key in registry);
  registry[key]=type;
  console.log(key);
} else if (action === 'retire' && registry[id] === type) {
  registry[id]='retired:'+type;
} else throw Error('Expected reserve TYPE or retire TYPE ID');
fs.writeFileSync(file+'.tmp',JSON.stringify(registry,null,2)+'\n',{flag:'wx'});
fs.renameSync(file+'.tmp',file);
