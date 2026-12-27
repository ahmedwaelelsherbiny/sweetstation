const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const core=require('../kitchen-core.js');
const header=core.HEADERS;
const order=['SS-TEST','20/12/2026','عميل','01012345678','توصيل','المنصورة','InstaPay','قطعة × 1','40','20','60','','جديد','بانتظار المراجعة'];

test('requires exact headers and normalizes missing values',()=>{
 assert.throws(()=>core.parseSheet([]),/عناوين/);
 assert.throws(()=>core.parseSheet([['bad']]),/عناوين/);
 const result=core.parseSheet([header,['SS-1']]);
 assert.equal(result[0].rowNumber,2);assert.equal(result[0].cells.length,14);assert.equal(result[0].cells[13],'');
});
test('uses correct row after sorting and rejects stale or duplicate IDs',()=>{
 const older=order.map(x=>x);older[0]='SS-OLD';
 const values=[header,older,order];
 assert.equal(core.findUnchanged(values,order),3);
 const changed=order.slice();changed[13]='مدفوع';
 assert.throws(()=>core.findUnchanged([header,changed],order),/اتغير/);
 assert.throws(()=>core.findUnchanged([header,order,order],order),/مكرر/);
 assert.throws(()=>core.findUnchanged([header],order),/غير موجود/);
 assert.throws(()=>core.validateUpdate('جاهز','مجهول'),/غير صالحة/);
});

class Element {
 constructor(id=''){this.id=id;this.children=[];this.disabled=false;this.hidden=false;this.value='';this.textContent='';this.dataset={};this.attributes={};this.className='';this.classList={toggle:()=>{}}}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this.children=children}
 setAttribute(k,v){this.attributes[k]=v}
 querySelectorAll(sel){const all=[];function walk(el){for(const c of el.children){if(c && typeof c==='object'){if(sel==='button'&&c.tag==='button')all.push(c);walk(c)}}}walk(this);return all}
}
function makeHarness() {
 const ids={};['login','dashboard','client','signin','logout','refresh','orders','message','active-count'].forEach(id=>ids[id]=new Element(id));
 const filters=[new Element(),new Element()];filters[0].dataset.filter='active';filters[1].dataset.filter='all';
 let values=[header,order.slice()],calls=[],auth;
 const document={hidden:false,getElementById:id=>ids[id],createElement:tag=>{const e=new Element();e.tag=tag;return e},querySelectorAll:s=>s==='.filter'?filters:[],addEventListener:()=>{}};
 const google={accounts:{oauth2:{initTokenClient:opts=>{auth=opts;return {requestAccessToken(){}}}}}};
 const sandbox={document,window:{google},google,localStorage:{getItem:()=>'',setItem:()=>{}},AbortController,Date,confirm:()=>true,setInterval:()=>0,KitchenCore:core,SweetTime:require('../time-format.js'),console,
  fetch:async(url,options)=>{calls.push({url,options});if(options.method==='PUT'){values[1][12]=JSON.parse(options.body).values[0][0];values[1][13]=JSON.parse(options.body).values[0][1];return {ok:true,json:async()=>({})}}return {ok:true,json:async()=>({values:values.map(r=>r.slice())})}}};
 vm.createContext(sandbox);vm.runInContext(fs.readFileSync('kitchen.js','utf8'),sandbox);
 return {ids,filters,calls,getAuth:()=>auth,mutate:fn=>fn(values),tick:()=>new Promise(r=>setImmediate(r))};
}
test('sign-in, token-only access, status update and logout',async()=>{
 const h=makeHarness();h.ids.client.value='invalid';h.ids.signin.onclick();assert.equal(h.calls.length,0);assert.match(h.ids.message.textContent,/Client ID/);
 h.ids.client.value='123-abc.apps.googleusercontent.com';h.ids.signin.onclick();h.getAuth().callback({access_token:'fake-token',expires_in:3600});await h.tick();
 assert.equal(h.calls.length,1);assert.equal(h.calls[0].options.headers.Authorization,'Bearer fake-token');assert.equal(h.ids.dashboard.hidden,false);
 const buttons=h.ids.orders.querySelectorAll('button');assert.equal(buttons.length,3);buttons[0].onclick();await h.tick();await h.tick();
 assert.equal(h.calls.filter(x=>x.options.method==='PUT').length,1);assert.match(h.calls.find(x=>x.options.method==='PUT').url,/M2%3AN2/);
 assert.deepEqual(JSON.parse(h.calls.find(x=>x.options.method==='PUT').options.body).values,[['قيد التحضير','بانتظار المراجعة']]);
 h.ids.logout.onclick();assert.equal(h.ids.dashboard.hidden,true);assert.equal(h.ids.orders.children.length,0);
});
test('does not write stale orders',async()=>{
 const h=makeHarness();h.ids.client.value='123-abc.apps.googleusercontent.com';h.ids.signin.onclick();h.getAuth().callback({access_token:'fake-token',expires_in:3600});await h.tick();
 h.mutate(values=>{values[1][12]='جاهز'});h.ids.orders.querySelectorAll('button')[0].onclick();await h.tick();
 assert.equal(h.calls.filter(x=>x.options.method==='PUT').length,0);assert.match(h.ids.message.textContent,/اتغير/);
});
