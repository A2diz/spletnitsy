// Retire old clients without ever reading or writing GitHub.
exports.handler=async()=>({
  statusCode:410,
  headers:{'Cache-Control':'no-store','Content-Type':'application/json','Access-Control-Allow-Origin':'*'},
  body:JSON.stringify({ok:false,error:'Обнови страницу клуба.'})
});
