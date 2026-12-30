global.window=global; global.document={addEventListener(){}};
global.localStorage={getItem(){return null},setItem(){},removeItem(){}};
const fs=require('fs'),assert=require('assert');
require('../../js/math-engine.js');require('../../js/stages-data.js');require('../../js/analytics-engine.js');
const M={esc:x=>x,mathText:x=>x}, app=fs.readFileSync('js/app.js','utf8');
const render=eval(app.match(/const pageHTML = (.*);/)[1]);
const rows=STAGES.map((s,i)=>{
 const run=new Analytics.StageRun(s.id);run.startQuiz();run.finishQuiz();
 const row=run.submit({score:2,understanding:5,engagement:5});
 assert.equal(row.stage_id,i+1);assert(render(s,true).includes('Trang '+(i+1)+' ·'));
 console.log(s.id,s.topic,s.rule.title);return row});
const csv=Analytics.toCSV(rows);
assert.equal(Buffer.from(csv).subarray(0,3).toString('hex'),'efbbbf');
assert.equal(Analytics.COLUMNS.length,14);console.log(csv)

const pageHTML=render,A={current:()=>({done:[1,2,3,4,5]})},B=null,SFX={play(){}},$=()=>null,ico=()=>'',mock=()=>[1,2,3,4,5].map(id=>({dataset:{p:String(id)},classList:{toggle(){}},setAttribute(){}}));
const tabs=mock(), panes=mock(),modal=(title,html)=>({el:{querySelectorAll:s=>s==='.bk-tab'?tabs:panes}});
const show=eval(app.slice(app.indexOf('const showBook = ')+17,app.indexOf('\n};',app.indexOf('const showBook = '))+2));
for(let i=1;i<=5;i++){
 show(i);assert.deepEqual(panes.filter(x=>!x.hidden).map(x=>x.dataset.p),[String(i)]);
 for(const tab of tabs){tab.onclick();assert.deepEqual(panes.filter(x=>!x.hidden).map(x=>x.dataset.p),[tab.dataset.p])}
}
console.log('PASS focus and 25 tab selections with mock DOM')
