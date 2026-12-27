/* Inventory dashboard: display helpers only; the database remains authoritative for stock. */
(function(root){
'use strict';
let currentData=null,currentExtra={linked:0,menuTotal:0,updated:null};

function translate(text){return root&&root.AdminI18n&&typeof root.AdminI18n.t==='function'?root.AdminI18n.t(text):text}
function english(){return !!(root&&root.AdminI18n&&root.AdminI18n.isEnglish&&root.AdminI18n.isEnglish())}
function byId(id){return typeof document!=='undefined'?document.getElementById(id):null}
function setText(id,value){const element=byId(id);if(element)element.textContent=value==null?'':String(value)}
function make(tag,className,text){const element=document.createElement(tag);if(className)element.className=className;if(text!==undefined)element.textContent=text;return element}
function clearElement(id){const element=byId(id);if(element)element.replaceChildren()}
function num(value){const n=Number(value);return Number.isFinite(n)?n:0}
function quantity(value){return String(Number(num(value).toFixed(6)))}
function money(value){return num(value).toLocaleString('en-US',{maximumFractionDigits:2})+(english()?' EGP':' ج.م')}
function marked(element){element.setAttribute('data-i18n-ignore','');return element}

function stockState(material){
 if(!material||typeof material!=='object')return'unset';
 const balance=Number(material.balance);
 if(balance<=0)return'out';
 if(material.reorder_level!==null&&material.reorder_level!==undefined&&balance<=Number(material.reorder_level))return'low';
 return material.reorder_level==null?'unset':'ok';
}

function summarizeInventory(data){
 const materials=data&&Array.isArray(data.materials)?data.materials:[];
 const counts={total:materials.length,out:0,low:0,unset:0,ok:0};
 let value=0,missingCost=0,priced=0;
 materials.forEach(material=>{
  counts[stockState(material)]++;
  const cost=Number(material&&material.unit_cost);
  const hasCost=!!material&&material.unit_cost!==null&&material.unit_cost!==undefined&&Number.isFinite(cost)&&cost>=0;
  if(!hasCost){missingCost++;return}
  priced++;value+=Math.max(0,num(material.balance))*cost;
 });
 return{counts,value,missingCost,priced,reviews:data&&Array.isArray(data.reviews)?data.reviews.length:0};
}

function statusRows(counts){
 const total=counts&&Number.isFinite(Number(counts.total))?Number(counts.total):0;
 return['ok','low','out','unset'].map(key=>{const count=counts&&Number.isFinite(Number(counts[key]))?Number(counts[key]):0;return{key,count,percent:total>0?count/total*100:0}});
}

function cairoDay(value){
 const date=value instanceof Date?value:new Date(value);
 if(!Number.isFinite(date.getTime()))return null;
 try{return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(date)}catch(_){return null}
}
function shiftDay(day,delta){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(day||'')))return null;
 const date=new Date(day+'T12:00:00Z');
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==day)return null;
 date.setUTCDate(date.getUTCDate()+delta);
 return date.toISOString().slice(0,10);
}

function movementDays(movements,today){
 const rows=[];
 for(let offset=6;offset>=0;offset--){const day=shiftDay(today,-offset);if(day)rows.push({day,receipt:0,consumption:0,adjustment:0,total:0})}
 if(!rows.length||!Array.isArray(movements))return rows;
 const byDay=Object.fromEntries(rows.map(row=>[row.day,row]));
 movements.forEach(movement=>{
  if(!movement||typeof movement!=='object')return;
  const bucket=byDay[cairoDay(movement.created_at)];if(!bucket)return;
  if(movement.kind==='receipt')bucket.receipt++;
  else if(movement.kind==='consumption')bucket.consumption++;
  else if(movement.kind==='adjustment')bucket.adjustment++;
  else return;
  bucket.total++;
 });
 return rows;
}

function valueRows(materials,limit){
 if(!Array.isArray(materials))return[];
 const rows=materials.map(material=>{
  if(!material||typeof material!=='object')return null;
  const cost=Number(material.unit_cost),balance=Number(material.balance);
  if(material.unit_cost===null||material.unit_cost===undefined||!Number.isFinite(cost)||cost<0||!Number.isFinite(balance)||balance<=0)return null;
  return{id:material.id,name:typeof material.name==='string'?material.name:'',unit:typeof material.unit==='string'?material.unit:'',balance,cost,value:balance*cost};
 }).filter(Boolean).sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name));
 const count=Number.isInteger(limit)&&limit>0?limit:5;
 return rows.slice(0,count);
}

const STATUS_LABELS={ok:'متوفر',low:'قرب يخلص',out:'نافد أو سالب',unset:'بدون حد تنبيه'};
function shortDay(day){return String(day).slice(5).split('-').reverse().join('/')}

function renderStatus(counts){
 const host=byId('inv-status-bars');if(!host)return;
 host.replaceChildren();
 const rows=statusRows(counts),empty=byId('inv-status-empty');if(empty)empty.hidden=counts.total>0;
 rows.forEach(row=>{
  const item=make('div','payment-bar-row inv-status-row inv-status-'+row.key);
  const head=make('div','payment-bar-head');
  head.append(make('span','',translate(STATUS_LABELS[row.key])),make('strong','',String(row.count)+' · '+row.percent.toFixed(0)+'%'));
  const track=make('div','payment-track'),fill=make('span','payment-fill inv-fill-'+row.key);
  if(fill.style)fill.style.width=Math.max(0,Math.min(100,row.percent))+'%';
  track.append(fill);item.append(head,track);host.append(item);
 });
}

function renderValues(rows){
 const host=byId('inv-value-bars');if(!host)return;
 host.replaceChildren();
 const empty=byId('inv-value-empty');if(empty)empty.hidden=rows.length>0;
 const max=rows.length?Math.max(...rows.map(row=>row.value)):0;
 rows.forEach(row=>{
  const item=make('div','payment-bar-row');
  const head=make('div','payment-bar-head');
  head.append(marked(make('span','',row.name)),make('strong','',money(row.value)));
  const track=make('div','payment-track'),fill=make('span','payment-fill');
  if(fill.style)fill.style.width=(max>0?Math.max(0,Math.min(100,row.value/max*100)):0)+'%';
  track.append(fill);
  const note=make('small','inv-bar-note',quantity(row.balance)+' '+row.unit+' × '+money(row.cost));
  item.append(head,track,note);host.append(item);
 });
}

function renderMovements(days){
 const host=byId('inv-movement-chart');if(!host)return;
 host.replaceChildren();
 const empty=byId('inv-movement-empty');if(empty)empty.hidden=days.some(row=>row.total>0);
 const max=days.length?Math.max(1,...days.map(row=>row.total)):1;
 days.forEach(row=>{
  const item=make('div','inv-movement-row');
  item.append(make('span','inv-movement-day',shortDay(row.day)));
  const track=make('div','inv-movement-track');
  [['receipt','inv-seg-receipt'],['consumption','inv-seg-consumption'],['adjustment','inv-seg-adjustment']].forEach(([key,className])=>{
   if(!row[key])return;
   const segment=make('span','inv-seg '+className);
   if(segment.style)segment.style.width=(row[key]/max*100)+'%';
   track.append(segment);
  });
  item.append(track,make('span','inv-movement-total',String(row.total)));
  host.append(item);
 });
}

function displayDateTime(value){
 if(!value)return'';
 try{if(root.SweetTime&&typeof root.SweetTime.formatDateTime==='function')return root.SweetTime.formatDateTime(value,english()?'en':'ar',{seconds:true})}catch(_){}
 return new Date(value).toLocaleString(english()?'en-GB':'ar-EG',{timeZone:'Africa/Cairo'});
}

function render(data,extra){
 if(!data)return;
 currentData=data;currentExtra=extra||{};
 const summary=summarizeInventory(data),counts=summary.counts;
 setText('inv-total',counts.total);
 setText('inv-value',money(summary.value));
 setText('inv-value-note',summary.missingCost?translate('بدون سعر وحدة: ')+summary.missingCost:translate('كل الخامات مسجل لها سعر وحدة'));
 setText('inv-out',counts.out);setText('inv-low',counts.low);setText('inv-unset',counts.unset);
 setText('inv-reviews',summary.reviews);
 setText('inv-linked',translate('الربط المحفوظ: ')+Number(currentExtra.linked||0)+' / '+Number(currentExtra.menuTotal||0));
 setText('inv-updated',currentExtra.updated?translate('آخر تحديث: ')+displayDateTime(currentExtra.updated):'');
 const state=byId('inv-deduction-state');
 if(state){const active=!!(data&&data.active_since);state.textContent=translate(active?'الخصم مفعّل':'الخصم غير مفعّل');state.className='stock-badge inv-deduction-'+(active?'active':'inactive')}
 renderStatus(counts);
 renderValues(valueRows(data.materials,5));
 renderMovements(movementDays(data.movements,cairoDay(new Date())||'1970-01-01'));
}

function refresh(){if(currentData)render(currentData,currentExtra)}
function clear(){currentData=null;currentExtra={linked:0,menuTotal:0,updated:null};['inv-total','inv-value','inv-value-note','inv-out','inv-low','inv-unset','inv-reviews','inv-linked','inv-updated','inv-deduction-state'].forEach(id=>setText(id,''));['inv-status-bars','inv-value-bars','inv-movement-chart'].forEach(clearElement)}

root.InventoryDashboard={stockState,summarizeInventory,statusRows,movementDays,valueRows,cairoDay,render,refresh,clear};
if(typeof module!=='undefined'&&module.exports)module.exports=root.InventoryDashboard;
})(typeof window==='undefined'?globalThis:window);
