(function(root){
'use strict';

const STATUSES=['جديد','قيد التحضير','جاهز','تم التسليم','ملغي'];
const PAYMENTS=['غير مدفوع','بانتظار المراجعة','مدفوع'];
let currentReport=null,currentInsights=null,currentFrom='',currentTo='',currentOrders=[],ordersInitialized=false,initialized=false;

function number(value){const n=Number(value);return Number.isFinite(n)&&n>=0?n:null}
function translate(text){return root&&root.AdminI18n&&typeof root.AdminI18n.t==='function'?root.AdminI18n.t(text):text}
function english(){return !!(root&&root.AdminI18n&&root.AdminI18n.isEnglish&&root.AdminI18n.isEnglish())}
function money(value){return Number(value||0).toLocaleString('en-US')+(english()?' EGP':' ج.م')}
function byId(id){return typeof document!=='undefined'?document.getElementById(id):null}
function setText(id,value){const element=byId(id);if(element)element.textContent=value==null?'':String(value)}
function make(tag,className,text){const element=document.createElement(tag);if(className)element.className=className;if(text!==undefined)element.textContent=text;return element}
function clearElement(id){const element=byId(id);if(element)element.replaceChildren()}

function collectionRate(ordered,paid){
 const total=number(ordered),collected=number(paid);
 return total===null||collected===null||total<=0?null:collected/total*100;
}

function monthsBefore(end,months){
 const result=new Date(end.getTime()),day=result.getUTCDate();
 result.setUTCDate(1);result.setUTCMonth(result.getUTCMonth()-months);
 const lastDay=new Date(Date.UTC(result.getUTCFullYear(),result.getUTCMonth()+1,0)).getUTCDate();
 result.setUTCDate(Math.min(day,lastDay));
 return result.toISOString().slice(0,10);
}
function periodRange(preset,today){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(today||'')))return null;
 const end=new Date(today+'T12:00:00Z');
 if(!Number.isFinite(end.getTime())||end.toISOString().slice(0,10)!==today)return null;
 const to=end.toISOString().slice(0,10);
 if(preset==='all')return{from:'',to:'',allTime:true};
 if(preset==='month')return{from:to.slice(0,8)+'01',to};
 if(preset==='3months'||preset==='6months'||preset==='year')return{from:monthsBefore(end,preset==='3months'?3:preset==='6months'?6:12),to};
 let days=preset==='today'?1:preset==='7'?7:preset==='30'?30:0;
 if(!days)return null;
 end.setUTCDate(end.getUTCDate()-days+1);
 return{from:end.toISOString().slice(0,10),to};
}

function trendRows(daily,limit){
 if(!Array.isArray(daily))return[];
 const rows=daily.map(row=>{
  if(!row||!/^\d{4}-\d{2}-\d{2}$/.test(String(row.day||'')))return null;
  const ordered=number(row.ordered),paid=number(row.paid),orders=number(row.orders);
  return ordered===null||paid===null||orders===null?null:{day:String(row.day),ordered,paid,orders};
 }).filter(Boolean).sort((a,b)=>a.day.localeCompare(b.day));
 const count=Number.isInteger(limit)&&limit>0?limit:14;
 return rows.slice(-count);
}

function summarizeOrders(rows){
 const statuses=Object.fromEntries(STATUSES.map(status=>[status,0]));
 const payments=Object.fromEntries(PAYMENTS.map(status=>[status,0]));
 let other=0,total=0;
 if(!Array.isArray(rows))return{total,statuses,payments,other};
 rows.forEach(row=>{
  if(!row||typeof row!=='object')return;
  total++;
  if(Object.prototype.hasOwnProperty.call(statuses,row.order_status))statuses[row.order_status]++;else other++;
  if(Object.prototype.hasOwnProperty.call(payments,row.payment_status))payments[row.payment_status]++;
 });
 return{total,statuses,payments,other};
}

function cairoTime(){
 try{return new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date())}catch(_){return''}
}
function shortDay(day){return String(day).slice(5).split('-').reverse().join('/')}

function renderTrend(daily){
 const host=byId('sales-trend');if(!host)return;
 const rows=trendRows(daily,14),empty=byId('sales-trend-empty'),note=byId('sales-trend-note');
 host.replaceChildren();
 if(!rows.length){if(empty)empty.hidden=false;if(note)note.textContent='';return}
 if(empty)empty.hidden=true;
 const maximum=Math.max(1,...rows.map(row=>Math.max(row.ordered,row.paid)));
 rows.forEach(row=>{
  const item=make('div','trend-item');
  const label=row.day+' · '+translate('المطلوب')+': '+money(row.ordered)+' · '+translate('المدفوع')+': '+money(row.paid);
  item.title=label;item.setAttribute('role','img');item.setAttribute('aria-label',label);
  const bars=make('div','trend-bars');
  const ordered=make('span','trend-bar trend-ordered'),paid=make('span','trend-bar trend-paid');
  if(ordered.style)ordered.style.height=(row.ordered/maximum*100)+'%';
  if(paid.style)paid.style.height=(row.paid/maximum*100)+'%';
  bars.append(ordered,paid);
  item.append(bars,make('span','trend-day',shortDay(row.day)),make('span','trend-count',String(row.orders)));
  host.append(item);
 });
 if(note)note.textContent=Array.isArray(daily)&&daily.length>rows.length?translate('يعرض الرسم آخر ١٤ يومًا؛ الجدول يشمل الفترة كاملة.'):'';
}

function renderPayments(methods){
 const host=byId('payment-bars');if(!host)return;
 host.replaceChildren();
 const rows=Array.isArray(methods)?methods.filter(row=>row&&number(row.paid)!==null):[];
 const total=rows.reduce((sum,row)=>sum+Number(row.paid),0);
 if(!rows.length){host.append(make('p','dashboard-empty',translate('مفيش مدفوعات مؤكدة في الفترة دي.')));return}
 rows.forEach(row=>{
  const item=make('div','payment-bar-row'),head=make('div','payment-bar-head');
  head.append(make('span','',translate(String(row.payment_method))+' · '+String(number(row.orders)||0)),make('strong','',money(row.paid)));
  const track=make('div','payment-track'),fill=make('span','payment-fill');
  const percentage=total>0?Number(row.paid)/total*100:0;
  if(fill.style)fill.style.width=Math.max(0,Math.min(100,percentage))+'%';
  track.append(fill);item.append(head,track);host.append(item);
 });
}

function render(report,insights,from,to){
 if(!report){clearReport();return}
 currentReport=report;currentInsights=insights||null;currentFrom=from||'';currentTo=to||'';
 const orders=number(report.order_count)||0,cancelled=number(report.cancelled_count)||0,rate=collectionRate(report.ordered_total,report.paid_total);
 setText('dashboard-orders',translate('الطلبات')+': '+orders);
 setText('dashboard-cancelled',translate('الطلبات الملغاة')+': '+cancelled);
 setText('dashboard-collection-rate',rate===null?'—':rate.toFixed(1)+'%');
 setText('dashboard-last-updated',translate('آخر تحديث: ')+cairoTime());
 renderTrend(report.daily);renderPayments(report.methods);
}

function renderOrders(rows){
 const host=byId('order-overview');if(!host)return;
 currentOrders=Array.isArray(rows)?rows:[];ordersInitialized=true;host.replaceChildren();
 if(!currentOrders.length){host.append(make('p','dashboard-empty',translate('مفيش طلبات حاليًا.')));return}
 const summary=summarizeOrders(currentOrders),chips=make('div','order-status-chips');
 STATUSES.forEach((status,index)=>{
  const chip=make('span','status-chip status-'+index,translate(status)+' · '+summary.statuses[status]);
  chips.append(chip);
 });
 if(summary.other)chips.append(make('span','status-chip',translate('حالة غير معروفة')+' · '+summary.other));
 host.append(chips);
 host.append(make('p','order-payment-summary',translate('مدفوع')+': '+summary.payments['مدفوع']+' · '+translate('بانتظار المراجعة')+': '+summary.payments['بانتظار المراجعة']+' · '+translate('غير مدفوع')+': '+summary.payments['غير مدفوع']));
}

function refresh(){if(currentReport)render(currentReport,currentInsights,currentFrom,currentTo);if(ordersInitialized)renderOrders(currentOrders)}
function clearReport(){currentReport=null;currentInsights=null;currentFrom=currentTo='';['dashboard-orders','dashboard-cancelled','dashboard-collection-rate','dashboard-last-updated'].forEach(id=>setText(id,''));clearElement('sales-trend');clearElement('payment-bars');const empty=byId('sales-trend-empty'),note=byId('sales-trend-note');if(empty)empty.hidden=true;if(note)note.textContent=''}
function clearOrders(){currentOrders=[];ordersInitialized=false;clearElement('order-overview')}
function clear(){clearReport();clearOrders()}

function todayCairo(){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const value=type=>parts.find(part=>part.type===type).value;
 return value('year')+'-'+value('month')+'-'+value('day');
}
function submitReport(form){if(!form)return;if(typeof form.requestSubmit==='function')form.requestSubmit();else if(typeof root.Event==='function')form.dispatchEvent(new root.Event('submit',{cancelable:true}))}
function init(){
 if(initialized||typeof document==='undefined')return;initialized=true;
 const buttons=Array.from(document.querySelectorAll('[data-period]'));
 const setActive=preset=>buttons.forEach(button=>{const active=button.dataset.period===preset;button.classList.toggle('active',active);button.setAttribute('aria-pressed',active?'true':'false')});
 buttons.forEach(button=>button.addEventListener('click',()=>{
  if(byId('refresh')&&byId('refresh').disabled)return;
  const range=periodRange(button.dataset.period,todayCairo());if(!range)return;
  const from=byId('date-from'),to=byId('date-to'),form=byId('report-form');if(!from||!to)return;
  const allTime=button.dataset.period==='all';from.required=!allTime;to.required=!allTime;if(form&&form.dataset)form.dataset.allTime=allTime?'true':'false';
  from.value=range.from;to.value=range.to;setActive(button.dataset.period);submitReport(form);
 }));
 ['date-from','date-to'].forEach(id=>{const input=byId(id);if(input)input.addEventListener('input',()=>{
  const form=byId('report-form');if(form&&form.dataset&&form.dataset.allTime==='true'){
   form.dataset.allTime='false';['date-from','date-to'].forEach(key=>{const field=byId(key);if(field)field.required=true});
  }
  setActive(null);
 })});
}

const api={collectionRate,periodRange,trendRows,summarizeOrders,render,renderOrders,refresh,clearReport,clearOrders,clear,init};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(root)root.SalesDashboard=api;
if(typeof document!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
}
})(typeof window!=='undefined'?window:globalThis);
