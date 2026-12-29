// Read only stored entries for visible catalog books. Project away private fields.
module.exports=async function collection(store,books,members,kind,project){
 const prefix=kind==='songs'?'songs-':'extras-';
 const {blobs}=await store.list({prefix});
 const ids=new Set(blobs.map(b=>b.key.slice(prefix.length)));
 const groups=[];
 for(const book of books){
  if(!ids.has(book.book_id)||book.hidden_from_catalog||!['current','discussed'].includes(book.status))continue;
  const record=await store.getWithMetadata(prefix+book.book_id,{type:'json'});
  if(record?.data[kind]?.length)groups.push({id:book.book_id,[kind]:project(record.data,members)})
 }
 return [200,{groups}]
};
