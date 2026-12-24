// Only approved aggregate fields may leave the old archive.
function publicRatings(state){
 const archive=Object.fromEntries(Object.entries(state.archive??{}).map(([key,row])=>[
   key,{rating:Number.isFinite(row.rating)?row.rating:null}
 ]));
 return {currentBookKey:state.currentBookKey,currentVotes:[],archive};
}
module.exports={publicRatings};
