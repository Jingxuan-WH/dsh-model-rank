// Offline interaction regressions: real React state, not a browser/layout substitute.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { LOCALES } from './i18n-helpers.mjs';
const code = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');
const models = Array.from({length:500}, (_,i)=>({id:`model-${i}`,name:`Model ${i}`}));
const inventory = {userModelsCount:500,userProviders:[{name:'demo',display:'Demo Gateway',models}]};
const metrics = {totalTokens:500,calls:500,sessions:1};
const rows = models.map((m,i)=>({model:m.id,display:m.name,provider:'demo',totalTokens:1,calls:1,localRank:i+1}));
const bucket = {metrics,byModel:rows,byProvider:[]};
const usage = {totals:metrics,ranges:{today:bucket,d7:bucket,d30:bucket,all:bucket},byDay:[],accounts:[]};
const snapshot = {version:1,arena:{rows:[]},usage:{weekly:[],month:[],marketShare:[]}};
const store = new Map();
globalThis.localStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
// documentElement.lang：DSH 把界面语言同步到 <html lang>，下面按 zh / en 各跑一遍
globalThis.document={getElementById:()=>null,head:{appendChild(){}},createElement:()=>({}),addEventListener(){},removeEventListener(){},visibilityState:'visible',documentElement:{lang:'zh-CN'}};
globalThis.window={__ModuleLoader__:{load(r){globalThis.registration=r;}}};
globalThis.fetch=()=>new Promise(()=>{}); // leave network pending; cached UI remains usable
new Function('window',code)(window);
const plugin=registration.factory(s=>{assert.equal(s,'react');return React;});
let Panel;
const L=(key,vars)=>plugin.__test.t(key,vars);
// 带占位符的文案只取占位符之前的固定前缀做 includes 匹配
const prefix=(key)=>plugin.__test.STRINGS[plugin.__test.currentLang()][key].split('{')[0];
await plugin.apply({slots:{inject(n,f){f();},register(o,c){if(o.name==='main')Panel=c;}},get(){},effect(f){return f();}});
function mount(data=usage,view='ranking'){
 store.set('dsh-model-rank:tab','local');
 store.set('dsh-model-rank:usage-view',view);
 store.set('dsh-model-rank:snapshot',JSON.stringify({snapshot,inventory,meta:{},at:Date.now()}));
 store.set('dsh-model-rank:usage',JSON.stringify({usage:data,at:Date.now()}));
 let tree; act(()=>{tree=TestRenderer.create(React.createElement(Panel));});return tree;
}
const tests=[];const test=(name,fn)=>tests.push([name,fn]);
test('responsive query container excludes the fixed drawer',()=>{
 // Accept both `container-type:` and the `container: name / type` shorthand.
 assert.ok(!/\.mrr-root\s*\{[^}]*container(?:-type)?\s*:/.test(code), 'root containment would capture its fixed drawer');
 assert.match(code,/\.mrr-inner\s*\{[^}]*container(?:-type)?\s*:/);
});
const cls=(tree,name)=>tree.root.findAll(n=>typeof n.type==='string'&&String(n.props.className||'').split(' ').includes(name));
const button=(tree,label)=>tree.root.findAllByType('button').find(n=>n.children.join('').includes(label));
test('500 model inventory mounts only a compact preview and can expand / collapse',()=>{
 const t=mount();try{
 assert.ok(cls(t,'mrr-modelchip').length<=8,'inventory must not mount all 500 chips');
 const more=button(t,prefix('local.expand'));assert.ok(more,'expansion control is discoverable');
 act(()=>more.props.onClick());assert.equal(more.props['aria-expanded'],true);
 assert.ok(cls(t,'mrr-modelchip').length<=50,'expanded inventory is paged');
 act(()=>button(t,L('local.collapse')).props.onClick());assert.ok(cls(t,'mrr-modelchip').length<=8);
 }finally{act(()=>t.unmount());}
});
test('long model usage ranking is bounded and pagination is reversible',()=>{
 const t=mount();try{
 const table=cls(t,'mrr-usage-modeltable')[0];assert.ok(table.findAllByType('tr').length<=11,'show 10 model rows initially');
 act(()=>button(t,L('common.next')).props.onClick());assert.ok(JSON.stringify(t.toJSON()).includes('Model 10'));
 act(()=>button(t,L('common.prev')).props.onClick());assert.ok(JSON.stringify(t.toJSON()).includes('Model 0'));
 }finally{act(()=>t.unmount());}
});
test('zero search results keep the same search field mounted and recover on clear',()=>{
 const t=mount();try{
 const input=t.root.findByType('input');act(()=>input.props.onChange({target:{value:'does-not-exist'}}));
 assert.equal(t.root.findByType('input'),input,'search must remain mounted');
 act(()=>t.root.findByType('input').props.onChange({target:{value:''}}));assert.ok(cls(t,'mrr-modelchip').length>0);
 }finally{act(()=>t.unmount());}
});
test('search finds a model beyond the preview without expanding manually',()=>{
 const t=mount();try{
 act(()=>t.root.findByType('input').props.onChange({target:{value:'Model 499'}}));
 assert.equal(cls(t,'mrr-modelchip').length,1);assert.ok(JSON.stringify(t.toJSON()).includes('Model 499'));
 }finally{act(()=>t.unmount());}
});
test('inventory remains available with no session usage',()=>{
 const t=mount({...usage,totals:{},ranges:{},byDay:[]});try{assert.ok(cls(t,'mrr-modelchip').length>0,'inventory is independent of usage');}finally{act(()=>t.unmount());}
});
test('each tab retains its own search without carrying a hidden filter into another view',()=>{
 const t=mount();try{
 act(()=>t.root.findByType('input').props.onChange({target:{value:'Model 499'}}));
 act(()=>t.root.findAllByType('button').find(n=>n.props['data-tab']==='arena').props.onClick());
 assert.equal(t.root.findByType('input').props.value,'');
 act(()=>t.root.findAllByType('button').find(n=>n.props['data-tab']==='local').props.onClick());
 assert.equal(t.root.findByType('input').props.value,'Model 499');
 }finally{act(()=>t.unmount());}
});
// 多工具用量：按工具筛选替换 KPI / 排行；按工具分布可点选；记住的工具没有用量时退回「全部工具」
const toolBucket=(total,model)=>({metrics:{totalTokens:total,calls:3,sessions:1},byModel:[{model,display:model,provider:'p',totalTokens:total,calls:3,localRank:1,tools:[]}],byProvider:[],
 byTool:[{tool:'claude',totalTokens:700,calls:2,share:0.7},{tool:'codex',totalTokens:300,calls:1,share:0.3}]});
const toolView=(total,model)=>({totals:{totalTokens:total,calls:3,sessions:1},ranges:{today:toolBucket(total,model),d7:toolBucket(total,model),d30:toolBucket(total,model),all:toolBucket(total,model)},byDay:[]});
const SH=8*3600e3;const shDay=(ms)=>new Date(ms+SH).toISOString().slice(0,10);
const hourNow=Math.floor(Date.now()/3600e3)*3600e3;
const byHour=Array.from({length:168},(_,i)=>{const t=hourNow-(167-i)*3600e3;return i>=165?{t,totalTokens:100,calls:1,estimatedCostUsd:0.01,tools:{claude:70,codex:30}}:{t,totalTokens:0,calls:0,estimatedCostUsd:null,tools:{}};});
const calendar=[40,20,1,0].map(d=>({day:shDay(Date.now()-d*86400e3),tokens:1000-d*10,calls:3+d,cost:0.1}));
const toolUsage={totals:{totalTokens:1000,calls:3,sessions:2},ranges:{today:toolBucket(1000,'mixed-model'),d7:toolBucket(1000,'mixed-model'),d30:toolBucket(1000,'mixed-model'),all:toolBucket(1000,'mixed-model')},
 byDay:[],byHour,calendar,accounts:[],views:{claude:{...toolView(700,'claude-only-model'),byHour,calendar},codex:{...toolView(300,'codex-only-model'),byHour,calendar}}};
const text=(t)=>JSON.stringify(t.toJSON());
test('tool filter swaps the dashboard to one tool and back',()=>{
 store.delete('dsh-model-rank:usage-tool');
 const t=mount(toolUsage);try{
 assert.ok(text(t).includes('mixed-model'),'all tools by default');
 const seg=t.root.findAll(n=>n.props&&n.props['aria-label']===L('usage.toolAria'))[0];assert.ok(seg,'tool switch is rendered');
 act(()=>seg.findAllByType('button').find(b=>b.children.join('').includes(L('tool.codex'))).props.onClick());
 assert.ok(text(t).includes('codex-only-model'),'ranking follows the chosen tool');
 assert.equal(cls(t,'mrr-usage-toolrow').length,0,'tool distribution hides while one tool is selected');
 assert.equal(store.get('dsh-model-rank:usage-tool'),'codex');
 act(()=>seg.findAllByType('button').find(b=>b.children.join('').includes(L('usage.toolAll'))).props.onClick());
 assert.ok(text(t).includes('mixed-model'));
 act(()=>cls(t,'mrr-usage-toolrow').find(n=>n.props['data-tool']==='claude').props.onClick());
 assert.ok(text(t).includes('claude-only-model'),'clicking a distribution row selects that tool');
 }finally{act(()=>t.unmount());store.delete('dsh-model-rank:usage-tool');}
});
test('a remembered tool without usage falls back to all tools',()=>{
 store.set('dsh-model-rank:usage-tool','gemini');
 const t=mount(toolUsage);try{assert.ok(text(t).includes('mixed-model'));}finally{act(()=>t.unmount());store.delete('dsh-model-rank:usage-tool');}
});
// 用量视图：概览 / 每日活跃 / 模型排行，选择会被记住
const viewBtn=(t,id)=>t.root.findAllByType('button').find(b=>b.props['data-view']===id);
test('usage views switch, hide the range switch on activity and remember the choice',()=>{
 store.delete('dsh-model-rank:usage-tool');
 const t=mount(toolUsage,'overview');try{
 assert.equal(cls(t,'mrr-ov').length,1,'overview renders');
 act(()=>viewBtn(t,'activity').props.onClick());
 assert.equal(cls(t,'mrr-act').length,1,'activity heatmap renders');
 assert.equal(store.get('dsh-model-rank:usage-view'),'activity');
 assert.equal(t.root.findAll(n=>n.props&&n.props['aria-label']===L('usage.rangeAria')).length,0,'no range switch on the heatmap');
 act(()=>viewBtn(t,'ranking').props.onClick());
 assert.equal(cls(t,'mrr-usage-modeltable').length,1,'ranking view keeps the model table');
 act(()=>viewBtn(t,'overview').props.onClick());
 assert.equal(cls(t,'mrr-ov').length,1);
 }finally{act(()=>t.unmount());store.delete('dsh-model-rank:usage-tool');}
});
test('overview tool rows pick a tool and the details switch between model and time',()=>{
 store.delete('dsh-model-rank:usage-tool');
 const t=mount(toolUsage,'overview');try{
 assert.equal(cls(t,'mrr-ov-series').length,2,'one line per tool');
 act(()=>cls(t,'mrr-ov-tool').find(n=>n.props['data-tool']==='codex').props.onClick());
 assert.equal(store.get('dsh-model-rank:usage-tool'),'codex');
 assert.ok(text(t).includes('codex-only-model'),'details follow the chosen tool');
 assert.equal(cls(t,'mrr-ov-series').length,1,'single tool draws one line');
 act(()=>cls(t,'mrr-ov-tool')[0].props.onClick());
 assert.equal(store.get('dsh-model-rank:usage-tool'),'all','clicking the selected tool goes back to all tools');
 const table=()=>cls(t,'mrr-ov-table')[0];
 assert.ok(text(t).includes('mixed-model'));
 act(()=>button(t,L('ov.byHour')).props.onClick());
 assert.equal(table().findAllByType('tbody')[0].findAllByType('tr').length,3,'three active hours');
 }finally{act(()=>t.unmount());store.delete('dsh-model-rank:usage-tool');}
});
test('activity heatmap switches metric, month view and period',()=>{
 const t=mount(toolUsage,'activity');try{
 const metricBtn=()=>cls(t,'mrr-act')[0].findAllByType('button').find(n=>n.children.join('')===L('act.metric.calls'));
 act(()=>metricBtn().props.onClick());assert.equal(metricBtn().props['data-active'],'1');
 assert.ok(cls(t,'mrr-act-week').length>=52,'year grid');
 const exact=(label)=>cls(t,'mrr-act')[0].findAllByType('button').find(n=>n.children.join('')===label);
 act(()=>exact(L('act.month')).props.onClick());
 assert.equal(cls(t,'mrr-act-month').length,1,'month grid');
 const arrows=()=>cls(t,'mrr-act-arrow');
 assert.equal(arrows()[1].props.disabled,true,'cannot go past the current month');
 const before=cls(t,'mrr-act-period')[0].children.join('');
 act(()=>arrows()[0].props.onClick());
 assert.notEqual(cls(t,'mrr-act-period')[0].children.join(''),before,'previous month');
 assert.equal(arrows()[1].props.disabled,false);
 }finally{act(()=>t.unmount());}
});
let failed=0;
for(const lang of LOCALES){
 document.documentElement.lang=lang==='zh'?'zh-CN':'en';
 assert.equal(plugin.__test.currentLang(),lang);
 for(const [name,fn] of tests){try{fn();console.log('PASS',`[${lang}]`,name);}catch(e){failed++;console.error('FAIL',`[${lang}]`,name,e.message);}}
}
assert.equal(failed,0,`${failed} local interaction regressions`);
