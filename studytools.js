/* Study Tools page: hub, courses, course page, timetable, tasks, countdown, CGPA. Uses the app's existing styles. */
(()=>{
const oldStudy=study;
let open=true,edit=false,more=true,ci=0,ttEdit=false,pred={};
const G={A:5,B:4,C:3,D:2,E:1,F:0};
const BASE=[['GST 111','Communication in English',2],['GST 112','Nigerian Peoples and Culture',2],['GST 212','Philosophy, Logic and Human Existence',2],['ENT 211','Entrepreneurship and Innovation',2],['GST 312','Peace and Conflict Resolution',2],['MTH 101','Elementary Mathematics I',2],['PHY 101','General Physics I',2],['CHM 101','General Chemistry I',2],['BIO 101','General Biology I',2],['COS 101','Introduction to Computing Sciences',3]];
const term=()=>S.term||(S.term={l:(S.profile&&S.profile.level)||'100',s:'1st'});
const key=()=>parseInt(term().l)+'-'+term().s;
const all=()=>S.courses||(S.courses=[]);
const mine=()=>all().map((c,i)=>({c,i})).filter(x=>!x.c.t||x.c.t==key());
const units=()=>mine().reduce((a,x)=>a+(+x.c.u||0),0);
const calc=a=>{const u=a.reduce((s,x)=>s+x.u,0);return{u,g:u?a.reduce((s,x)=>s+x.u*x.g,0)/u:0}};
const past=()=>(S.past5||[]).filter(p=>p.g!=null).map(p=>({u:p.u,g:p.g}));
const cls=g=>g>=4.5?'First class':g>=3.5?'Second class upper':g>=2.4?'Second class lower':g>=1.5?'Third class':g>=1?'Pass':'—';
const q=v=>`'${v}'`;
const to=v=>{seg=v;R();const s=$('#sc');if(s)s.scrollTop=0};
const head=(t,back,right)=>`<div class="row st" style="margin-top:0"><button class="circle" aria-label="Back" style="width:44px;height:44px" onclick="ST.to(${q(back||'')})">${ic('back','width:20px;height:20px')}</button>${right||''}</div><h1 style="font-size:28px;margin-top:8px">${t}</h1>`;
const tint=i=>{const k={clock:'peach',flame:'peach',notes:'peach',check:'mint',quiz:'mint',func:'mint',calendar:'sky',book:'sky',play:'sky'}[i]||'lav';return `background:var(--${k});color:${{peach:'#B24A12',mint:'var(--mint-i)',sky:'#1B5FA8',lav:'var(--accent-d)'}[k]}`};
const tile=(l,i,fn,n)=>`<div class="tile" role="button" onclick="${fn}"><div class="c" style="${tint(i)}">${ic(i)}</div>${l}${n!=null?`<span class="cap">${n}</span>`:''}</div>`;
const btn=(t,fn,p)=>`<button class="btn ${p?'p':''} w" style="margin:8px 0" onclick="${fn}">${t}</button>`;
const inp=(id,ph,extra)=>`<input class="inp" id="${id}" placeholder="${ph}" ${extra||''}>`;

function hub(){const c=calc(past()),m=mine();return `<h1 style="font-size:28px;margin-top:20px">Study tools</h1>
<section class="card"><div class="top"><b>${parseInt(term().l)} level</b><span>${term().s} semester</span></div><div class="row" style="margin:10px 0 0"><span class="cap">${plr(m.length,'course')} · ${plr(units(),'unit')} · CGPA ${c.g.toFixed(2)}</span><a role="button" onclick="ST.to('x:term')">Change semester</a></div></section>
<section class="st-row">${[['Timetable','clock',"ST.to('x:tt')"],['Tasks','check',"ST.to('x:tasks')"],['Calendar','calendar',"go('cal')"],['Countdown','flame',"ST.to('x:count')"],['CGPA','stats',"ST.to('x:cgpa')"]].map(t=>`<div role="button" onclick="${t[2]}"><i style="${tint(t[1])}">${ic(t[1])}</i>${t[0]}</div>`).join('')}</section>
<div class="row"><h3>Your courses</h3><a role="button" onclick="ST.edit()">${edit?'Done':'Edit courses'}</a></div>
${m.map((x,n)=>`<div class="task" role="button" onclick="ST.course(${x.i})"><div class="c" style="background:var(--lav);color:var(--accent-d)"><b>${n+1}</b></div><div class="m"><b>${esc(x.c.code||x.c.n)}</b><span>${x.c.code?esc(x.c.n)+' · ':''}${plr(+x.c.u||0,'unit')}</span></div>${edit?`<button class="go" aria-label="Remove course" onclick="event.stopPropagation();delCo(${x.i})">${ic('x')}</button>`:''}</div>`).join('')||'<p class="cap">No courses yet. Add your first one.</p>'}
${btn('Add course',"ST.to('x:add')",1)}
<div class="row" role="button" onclick="ST.more()"><h3>More study tools</h3><a>${more?'Hide':'Show'}</a></div>${more?`<section class="grid sgrid">${[['cards','Flashcards','cards'],['asg','Assignment','func'],['past','Past questions','past'],['read','Reader','book']].map(t=>tile(t[1],t[2],`openTool('${t[0]}')`)).join('')}</section>`:''}`}

const views={
add:()=>head('Add course')+inp('sn','Search code or title','autocomplete="off" oninput="ST.sug(this.value)"')+'<div id="sg"></div>'+'<div class="st-2">'+inp('sc0','Course code')+inp('su','Units','type="number" min="0" max="12" inputmode="numeric"')+'</div>'+btn('Add course','ST.add()',1),
term:()=>head('Change semester')+`<select class="inp" id="tl">${[100,200,300,400,500,600].map(l=>`<option ${l==parseInt(term().l)?'selected':''}>${l}</option>`).join('')}</select><select class="inp" id="ts">${['1st','2nd'].map(s=>`<option ${s==term().s?'selected':''}>${s}</option>`).join('')}</select>`+btn('Save semester','ST.term()',1),
course:()=>{const c=all()[ci];if(!c)return hub();if(!c.d)describe(c);const n=k=>allItems().filter(x=>x.k==k&&x.course==c.n).length,d=c.d||(busy[c.n]==1?'Writing a description…':'Description will appear when the AI is available.');return head(esc(c.n),'',`<button class="circle" aria-label="Edit details" style="width:44px;height:44px" onclick="ST.to('x:info')">${ic('edit','width:20px;height:20px')}</button>`)+`<section class="card"><p class="cap">${esc(c.code||'No code')} · ${plr(+c.u||0,'unit')}</p><p>${esc(c.more?d:d.slice(0,110))}${d.length>110?`${c.more?'':'…'} <a role="button" onclick="ST.see()">${c.more?'See less':'See more'}</a>`:''}</p></section><section class="grid sgrid">${tile('Course outline','notes',"ST.to('x:outline')",(c.o||[]).length)}${tile('Course material','book',"ST.to('x:mat')",(c.m||[]).length)}${tile('Flashcards','cards',"ST.tool('cards')")}${tile('MCQ','quiz',"ST.tool('quiz')",n('quiz'))}${tile('Notes','notes',"ST.tool('notes')",n('note'))}${tile('Past questions','past',"ST.tool('past')")}${tile('YouTube videos','play',"ST.tool('vid')")}</section>`},
info:()=>{const c=all()[ci];return head('Course details','x:course')+inp('ic','Course code',`value="${esc(c.code||'')}"`)+inp('iu','Units',`type="number" value="${+c.u||''}"`)+`<textarea class="inp" id="id" rows="5" placeholder="Brief description">${esc(c.d||'')}</textarea>`+btn('Save details','ST.info()',1)},
outline:()=>head('Course outline','x:course')+((all()[ci].o||[]).map((t,i)=>`<div class="task"><div class="m"><b>${i+1}. ${esc(t)}</b></div><button class="go" aria-label="Remove topic" onclick="ST.delO(${i})">${ic('x')}</button></div>`).join('')||'<p class="cap">No topics yet.</p>')+inp('ot','Add a topic')+btn('Add topic','ST.addO()',1),
mat:()=>{const m=all()[ci].m||[];return head('Course material','x:course')+`<label class="card st-up"><i style="${tint('book')}">${ic('plus')}</i><b>Upload material</b><span class="cap">PDF, Word, slides or images</span><input type="file" hidden onchange="ST.up(this.files[0])"></label>`+(m.map((x,i)=>`<div class="task" role="button" onclick="ST.openF(${i})"><div class="c" style="${tint('notes')}">${ic('notes')}</div><div class="m"><b>${esc(x.n)}</b><span>Tap to download</span></div><button class="go" aria-label="Remove file" onclick="event.stopPropagation();ST.delM(${i})">${ic('x')}</button></div>`).join('')||'<p class="cap" style="text-align:center">No materials yet.</p>')+'<p class="cap" style="text-align:center">Files stay on this phone.</p>'},
tt:()=>{const D=['Mon','Tue','Wed','Thu','Fri','Sat'],t=S.tt||{};return head('Timetable','',`<button class="circle" aria-label="Edit timetable" style="width:44px;height:44px" onclick="ST.tte()">${ttEdit?ic('check'):'✎'}</button>`)+`<p class="cap">${ttEdit?'Tap a slot to fill or clear it.':'Swipe for Thursday to Saturday.'}</p><div style="overflow-x:auto"><table style="width:196%;table-layout:fixed;border-collapse:collapse;font-size:12px"><tr><th style="width:44px"></th>${D.map(d=>`<th>${d}</th>`).join('')}</tr>${Array.from({length:11},(_,i)=>i+8).map(h=>`<tr><td class="cap">${h}:00</td>${D.map(d=>`<td style="height:48px;border:1px solid var(--lav);text-align:center;overflow:hidden" onclick="ST.slot('${d}${h}')">${esc(t[d+h]||'')}</td>`).join('')}</tr>`).join('')}</table></div>`},
tasks:()=>head('Tasks')+((S.tasks||[]).map((x,i)=>`<div class="task ${x.d?'is-done':''}"><div class="m"><b>${esc(x.t)}</b></div><button class="go ${x.d?'done':''}" aria-label="Toggle task" onclick="tg(${i})">${ic('check')}</button></div>`).join('')||'<p class="cap">No tasks yet.</p>')+inp('tk','Add a task')+btn('Add task','addT()',1),
count:()=>head('Countdown')+examC(),
cgpa:()=>{const c=calc(past()),cur=mine().filter(x=>pred[x.i]).map(x=>({u:+x.c.u||0,g:G[pred[x.i]]})),p=calc(past().concat(cur));return head('CGPA calculator')+`<section class="card" style="text-align:center"><h1>${c.g.toFixed(2)} / 5.00</h1><p class="cap">${cls(c.g)} · ${plr(c.u,'unit')} completed</p></section><div class="row"><h3>Predict this semester</h3></div>${mine().map(x=>`<div class="task"><div class="m"><b>${esc(x.c.code||x.c.n)}</b><span>${plr(+x.c.u||0,'unit')}</span></div><select aria-label="Expected grade" onchange="ST.pred(${x.i},this.value)"><option value="">Grade</option>${Object.keys(G).map(g=>`<option ${pred[x.i]==g?'selected':''}>${g}</option>`).join('')}</select></div>`).join('')||'<p class="cap">Add courses to predict.</p>'}${cur.length?`<p><b>Predicted CGPA: ${p.g.toFixed(2)}</b> (${cls(p.g)})</p>`:''}<div class="row"><h3>Past semesters</h3></div>${(S.past5||[]).map((s,i)=>`<div class="task"><div class="m"><b>${esc(s.n)}</b><span>${s.u} units · GPA ${(s.g||0).toFixed(2)}${s.g==null?' (not graded)':''}</span></div><button class="go" aria-label="Remove semester" onclick="ST.delP(${i})">${ic('x')}</button></div>`).join('')}<details><summary class="btn w">Add past semester</summary>${inp('pn','Semester, e.g. 100 level 1st')}${inp('pu','Units','type="number"')}${inp('pg','GPA (leave empty if not graded)','type="number" step="0.01"')}${btn('Add semester','ST.addP()',1)}</details>`}
};
study=()=>!seg?hub():seg.startsWith('x:')?views[seg.slice(2)]():oldStudy();

const db=()=>new Promise((ok,no)=>{const r=indexedDB.open('st-files',1);r.onupgradeneeded=()=>r.result.createObjectStore('f');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const keep=()=>{save();R()};
let found=[];
const busy={};
async function describe(c){if(busy[c.n])return;busy[c.n]=1;let o='';try{const sm=await aiSample('asg');if(sm)await sm('You write university course descriptions. Plain text, no markdown, at most 60 words.','Course: '+(c.code||'')+' '+c.n,{cache:false,onText:({text})=>{o=text}})}catch(e){o=''}busy[c.n]=2;if(o){c.d=o.trim();save()}if(V=='study'&&seg=='x:course')R()}
window.ST={to,
delM(i){if(confirm('Remove this file?')){all()[ci].m.splice(i,1);keep()}},
fold(){open=!open;R()},more(){more=!more;R()},edit(){edit=!edit;R()},
course(i){ci=i;to('x:course')},
sug(v){v=v.toLowerCase().trim();found=v?(S.catalog||[]).concat(BASE).filter(x=>(x[0]+' '+x[1]).toLowerCase().includes(v)).slice(0,6):[];$('#sg').innerHTML=found.map((x,i)=>`<div class="task" role="button" onclick="ST.pick(${i})"><div class="m"><b>${esc(x[0])}</b><span>${esc(x[1])}</span></div></div>`).join('')},
pick(i){const x=found[i];$('#sn').value=x[1];$('#sc0').value=x[0];$('#su').value=x[2];$('#sg').innerHTML=''},
add(){const n=V$('sn'),code=V$('sc0').toUpperCase(),u=+V$('su');if(!n||!(u>=0&&V$('su')))return toast('Enter the course and its units');if(mine().some(x=>x.c.n==n))return toast('Course already added');all().push({n,code,u,t:key(),f:[]});(S.catalog=S.catalog||[]).some(x=>x[1]==n)||S.catalog.push([code,n,u]);save();to('')},
term(){S.term={l:V$('tl'),s:V$('ts')};pred={};save();to('')},
tool(k){const c=all()[ci];cc=c.n;cf='';if(k=='vid')vc=c.n;openTool(k)},
see(){const c=all()[ci];c.more=!c.more;keep()},
info(){Object.assign(all()[ci],{code:V$('ic').toUpperCase(),u:+V$('iu'),d:V$('id')});save();to('x:course')},
addO(){const t=V$('ot');if(t){(all()[ci].o=all()[ci].o||[]).push(t);keep()}},
delO(i){all()[ci].o.splice(i,1);keep()},
async up(f){if(!f)return;try{const id=Date.now()+'-'+f.name,d=await db(),t=d.transaction('f','readwrite');t.objectStore('f').put(f,id);t.oncomplete=()=>{(all()[ci].m=all()[ci].m||[]).push({n:f.name,id});keep()};t.onerror=t.onabort=()=>toast('Could not save the file')}catch(e){toast('Could not save the file')}},
async openF(i){const d=await db(),r=d.transaction('f').objectStore('f').get(all()[ci].m[i].id);r.onsuccess=()=>{if(!r.result)return toast('This file is on another device');const a=document.createElement('a');a.href=URL.createObjectURL(r.result);a.download=all()[ci].m[i].n;a.click()}},
tte(){ttEdit=!ttEdit;R()},
slot(k){if(!ttEdit)return;const t=S.tt=S.tt||{},v=prompt('Course or activity (empty to clear)',t[k]||'');if(v===null)return;v.trim()?t[k]=v.trim():delete t[k];keep()},
pred(i,g){pred[i]=g;R()},
addP(){const n=V$('pn'),u=+V$('pu'),g=V$('pg');if(!n||!(u>0)||(g&&!(g>=0&&g<=5)))return toast('Enter a name, units and a GPA from 0 to 5');(S.past5=S.past5||[]).push({n,u,g:g?+g:null});keep()},
delP(i){S.past5.splice(i,1);keep()}
};
if(V=='study')R();
})();
