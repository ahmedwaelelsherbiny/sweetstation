const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
class Element{
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.parentElement=null;this.disabled=false;this.hidden=false;this.value='';this.textContent='';this.className='';this.events={};this.attributes={};this.classList={toggle(){},add(){},remove(){},contains(){return false}}}
 append(...xs){for(const x of xs){x.parentElement=this;this.children.push(x)}}
 replaceChildren(...xs){this.children=[];this.append(...xs)}
 addEventListener(k,f){this.events[k]=f}
 setAttribute(k,v){this.attributes[k]=String(v);this[k]=v}
 reset(){}focus(){}scrollIntoView(){}
 get options(){return this.children}
}
async function flush(){for(let i=0;i<12;i++)await new Promise(r=>setImmediate(r))}
function setup(failDepreciation=false){
 const ids={},listeners={},calls=[];let saved=false;const amount=15.5;
 const get=id=>ids[id]||(ids[id]=new Element());
 const document={getElementById:get,createElement:tag=>new Element(tag),addEventListener:(k,f)=>{(listeners[k]||(listeners[k]=[])).push(f)},dispatchEvent:e=>{for(const f of listeners[e.type]||[])f(e)},querySelectorAll:()=>[],documentElement:{lang:'ar',dir:'rtl'}};
 get('profit').parentElement=new Element('div');
 const depreciationRow=()=>({id:'dep-1',expense_date:'2026-12-20',kind:'fixed',category:'إهلاك',description:'Machine',amount,cost_class:'other',revision:0,created_at:'2026-12-20T00:00:00Z'});
 const SweetBackend={async call(path,body,token){calls.push({path,body,token});if(path.endsWith('ss_save_depreciation')){saved=true;return depreciationRow()}if(path.endsWith('ss_expense_report'))return {basis:'estimated_profit_v1',sales:100,fixed:saved?amount:0,variable:0,expenses:saved?amount:0,profit:saved?100-amount:100,expense_count:saved?1:0,rows:saved?[depreciationRow()]:[]};if(path.endsWith('ss_paid_net_profit_report'))return {basis:'paid_net_profit_v2',revenue:100,ingredient_cost:10,other_expenses:saved?20+amount:20,waste_cost:0,ingredient_purchases_excluded:0,unclassified_expenses:0,incomplete_orders:0,net_profit:saved?70-amount:70,waste_rows:[]};if(path.endsWith('ss_depreciation_report')){if(failDepreciation)throw Error('depreciation unavailable');return {basis:'depreciation_report_v1',depreciation:saved?amount:0,expense_count:saved?1:0,rows:saved?[depreciationRow()]:[]}};if(path.endsWith('ss_inventory_data'))return {materials:[]};if(path.endsWith('ss_cost_products'))return [];if(path.endsWith('ss_cost_status'))return {started_at:null};throw Error('unexpected '+path)}};
 const session={access:'token',expires:Date.now()+3600000},storage=new Map();
 const window={addEventListener(){},crypto:{randomUUID:()=> '00000000-0000-4000-8000-000000000000'}};
 const context={document,SweetBackend,window,AdminI18n:{t:s=>s,isEnglish:()=>false},AdminSession:{get:async()=>session,watch:()=>()=>{}},AdminPrint:{expenses(){}},sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},confirm:()=>true,Intl,Date,Number,String,JSON,Promise,setImmediate,console,Event:class{constructor(type){this.type=type}},CustomEvent:class{constructor(type,init){this.type=type;Object.assign(this,init)}}};
 for(const id of ['depreciation-amount','depreciation-description'])get(id);
 vm.runInNewContext(fs.readFileSync('expenses.js','utf8'),context);
 return {ids,calls,document,async login(){document.dispatchEvent({type:'admin-login'});await flush()},async submit(){await ids['depreciation-form'].events.submit({preventDefault(){}});await flush()}};
}
test('manual depreciation saves an expense and refreshes sales, ledger and profit displays',async()=>{
 const h=setup();await h.login();const d=h.ids;
 d.from.value='2026-12-01';d.to.value='2026-12-31';d['depreciation-date'].value='2026-12-20';d['depreciation-amount'].value='15.50';d['depreciation-description'].value='Machine';
 await h.submit();
 const save=h.calls.find(c=>c.path.endsWith('ss_save_depreciation'));assert.ok(save);assert.equal(save.token,'token');assert.equal(save.body.p_date,'2026-12-20');assert.equal(save.body.p_amount,15.5);assert.equal(save.body.p_description,'Machine');
 assert.equal(d['depreciation-amount'].value,'');assert.match(d['depreciation-total'].textContent,/15\.50/);assert.match(d['net-depreciation'].textContent,/15\.50/);assert.match(d['net-value'].textContent,/54\.50/);assert.equal(d.rows.children.length,1);assert.match(d['depreciation-message'].textContent,/تم حفظ الإهلاك/);
});
test('saving outside the selected period shows a clear warning',async()=>{const h=setup();await h.login();const d=h.ids;d.from.value='2026-12-01';d.to.value='2026-12-31';d['depreciation-date'].value='2026-11-30';d['depreciation-amount'].value='10';await h.submit();assert.match(d['depreciation-message'].textContent,/خارج الفترة/)});
test('finance report remains available if the depreciation report cannot load',async()=>{const h=setup(true);await h.login();assert.equal(h.ids['net-section'].hidden,false);assert.match(h.ids['depreciation-total'].textContent,/تعذر تحميل تقرير الإهلاك/);assert.match(h.ids['finance-message'].textContent,/تم تحديث التقرير/)});
test('invalid depreciation precision is rejected without a save request',async()=>{
 const h=setup();await h.login();h.ids['depreciation-amount'].value='1.234';await h.submit();assert.equal(h.calls.some(c=>c.path.endsWith('ss_save_depreciation')),false);assert.match(h.ids['depreciation-message'].textContent,/راجع تاريخ الإهلاك/);
});
