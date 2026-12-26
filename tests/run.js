// Regression checks for the synthetic demo. Run from the repository root: node tests/run.js
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
// app.js expects a page, so a stand-in element accepts whatever the page setup does to it.
const element=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>'':k==='length'?0:element(),set:()=>true,apply:()=>element()});
const context=vm.createContext({console,document:{querySelector:element,querySelectorAll:()=>[],addEventListener(){},createElement:element,body:element()},location:{hash:''},history:{replaceState(){}},addEventListener(){},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},Blob:function(){},URL:{}});
context.window=context;
vm.runInContext(read('data.js')+'\n'+read('app.js')+'\nthis.api={D,state,rows,sum,runPolicy,projection,contributionRows,filtered,defaultPolicy,otherReceipts,aggregate};',context);
const {D,state,rows,sum,runPolicy,projection,contributionRows,filtered,defaultPolicy,aggregate}=context.api;
let passed=0,failed=0;
function check(name,ok){ok?passed++:failed++;console.log((ok?'PASS ':'FAIL ')+name);}
const near=(a,b,tolerance=1)=>Math.abs(a-b)<=tolerance;
function scenario(values={}){state.scenario={...defaultPolicy(),...values};return projection();}
const db=D.db,all=rows.flatMap(r=>r.taxes),imports=rows.filter(r=>r.flow==='Import');

check('Line identifiers are unique',new Set(db.lines.map(l=>l.id)).size===db.lines.length);
check('Every assessment and payment links to its parent',all.length===db.assessments.length&&all.every(t=>t.payment));
check('Benchmark equals assessment plus relief',all.every(t=>t.benchmark===t.assessed+t.relief));
check('Net payment never exceeds the assessment',all.every(t=>t.payment.net<=t.assessed));
check('Import CIF equals FOB plus freight plus insurance',imports.every(r=>r.value===r.fob+r.freight+r.insurance));
check('Medical relief applies only to medicaments',rows.every(r=>r.scheme!=='Medical relief'||r.chapter==='30'));
check('Alcohol and tobacco receive no relief scheme',rows.every(r=>!['22','24'].includes(r.chapter)||r.scheme==='None'));
check('Regional preference requires ECOWAS origin',rows.every(r=>r.scheme!=='Regional preference'||r.country==='Ghana'));
check('Crude oil and cocoa are mainly exported',['27','18'].every(c=>rows.filter(r=>r.chapter===c&&r.flow==='Export').length>rows.filter(r=>r.chapter===c&&r.flow==='Import').length));
check('Home use is the main import procedure',imports.filter(r=>r.procedure==='Home use').length>imports.length*.75);
check('Open special-regime entries have no payment',rows.filter(r=>r.audit.open).every(r=>r.taxes.every(t=>t.payment.net===0)));
check('Every overdue entry is an open entry',rows.every(r=>!r.audit.overdue||r.audit.open));
check('CISS and the 4% FOB charge are never both applied',imports.every(r=>{const t=D.calculate(r,{chargeProfile:'fob4-demo'});return t.find(x=>x.component==='CISS').assessed===0;}));
check('Zero-change replay reproduces recorded bills',near(runPolicy(filtered(),0,defaultPolicy()).assessed,runPolicy(filtered(),0,defaultPolicy()).base));
let p=scenario();check('Unchanged policy equals the baseline',near(p.totals.policy,p.totals.baseline));
p=scenario({vatRate:10});check('A higher VAT rate raises projected cash',p.change>0&&p.forgone===0);
p=scenario({vatRate:5});check('A lower VAT rate produces cash forgone',p.change<0&&near(p.forgone,-p.change));
p=scenario({vatRate:10,startOffset:12});check('A policy starting after the horizon has no effect',near(p.change,0));
p=scenario({vatRate:10});check('Component totals reconcile to projected cash',near(sum(p.components,'policy'),p.totals.policy));
for(const elasticity of [0,-.1,-.6,-2]){p=scenario({vatRate:10,mode:'behavioural',elasticity});check('Range contains the central path at elasticity '+elasticity,p.totals.low<=p.totals.policy+1&&p.totals.high>=p.totals.policy-1);}
const fixed=scenario({vatRate:10}).totals.policy;p=scenario({vatRate:10,mode:'behavioural',elasticity:-.1});check('Range never assumes imports rise when tax rises',p.totals.high<=fixed+1);
scenario();const c=contributionRows();check('Revenue components sum to the total change',near(sum(c.data,r=>r.current-r.prior),c.change));
const count=rows.length;D.append();D.reset();check('Resetting the live simulation restores the original records',D.join().length===count);
const html=read('index.html'),css=read('styles.css');
check('The page asks search engines not to index it',/name="robots" content="noindex/.test(html));
check('The synthetic-data badge is never hidden',!/\.demo-badge\{display:none/.test(css));
console.log(`${passed} passed, ${failed} failed`);process.exitCode=failed?1:0;
