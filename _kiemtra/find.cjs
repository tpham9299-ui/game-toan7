global.window=global;
for(let n of ['math-engine','problem-gen','stages-data'])require('../js/'+n+'.js');
const src=require('fs').readFileSync('js/problem-gen.js','utf8')
const rng=eval('('+src.slice(src.indexOf('function rng'),src.indexOf('function shuffle')).trim()+')')
let found=new Set;
for(let n=1;n<5000000 && found.size<4;n++){
 const code='HS'+n, get=id=>generateStage(id,code,'7A1',1).explore;
 function ok(id,e){found.add(id);console.log(id,code,JSON.stringify(e))}
 if(!found.has(1)&&n%2===0){let e=get(1)[0];if(e.poly+''=='-6,2'&&e.turns[0]==-6&&e.turns.includes(-2))ok(1,e)}
 if(!found.has(2)){
 let r=rng([code,'7A1',1,2]);if(r()>=.75&&Math.floor(r()*4)==2&&r()<.25&&r()>=2/3){
 let e=get(2)[0];if(e.terms.map(t=>t.c)+''=='5,-3,1,7,-2,-2')ok(2,e.terms)}}
 if(!found.has(3)){
 let r=rng([code,'7A1',1,5]);r();r();r();if(Math.floor(r()*4)==1&&r()<1/6&&r()<.5){
 let e=get(3)[0];if(e.poly+''=='3,3'&&e.gems.sort()+''=='-1,-4,-6,0,1,3,5')ok(3,get(3)[0])}}
 if(!found.has(5)){
 let r=rng([code,'7A1',1,4]);if(r()<.5&&Math.floor(r()*7)==2&&r()<.5&&Math.floor(r()*5)==3&&r()>=.5&&Math.floor(r()*5)==1&&r()<.5){
 let e=get(5),h=e[2].hand.map(t=>t.c+'x'+t.d);
 if(h.sort()+''=='-1x1,-2x0,-3x0,-3x1,1x1,1x2')ok(5,[e[0].pb,e[0].cells[0],e[2].pb,e[2].hand])
 }}
}
