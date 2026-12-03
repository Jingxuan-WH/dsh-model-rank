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
function mount(data=usage){
 store.set('dsh-model-rank:tab','local');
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
const toolUsage={totals:{totalTokens:1000,calls:3,sessions:2},ranges:{today:toolBucket(1000,'mixed-model'),d7:toolBucket(1000,'mixed-model'),d30:toolBucket(1000,'mixed-model'),all:toolBucket(1000,'mixed-model')},
 byDay:[],accounts:[],views:{claude:toolView(700,'claude-only-model'),codex:toolView(300,'codex-only-model')}};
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
let failed=0;
for(const lang of LOCALES){
 document.documentElement.lang=lang==='zh'?'zh-CN':'en';
 assert.equal(plugin.__test.currentLang(),lang);
 for(const [name,fn] of tests){try{fn();console.log('PASS',`[${lang}]`,name);}catch(e){failed++;console.error('FAIL',`[${lang}]`,name,e.message);}}
}
assert.equal(failed,0,`${failed} local interaction regressions`);
