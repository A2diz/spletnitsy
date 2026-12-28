function checkLetter(task,done,title,filled){
 if(!done||filled)return [409,'Эту букву уже заняли или запись нельзя изменить'];
 const first=title.normalize('NFC').replace(/^[\s\p{P}]+/u,'')[0]?.toUpperCase();
 if(!first||first!==task.rules.letter)return [400,'Название должно начинаться с буквы «'+task.rules.letter+'»'];
}
module.exports={checkLetter};
