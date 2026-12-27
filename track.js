(function(){
'use strict';
const key='ss_last_order_id',valid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const digits=s=>s.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=1776?1776:1632)));
const timeLanguage=()=>document.documentElement&&document.documentElement.lang==='ar'?'ar':'en';
const displayTime=value=>SweetTime.formatTime(value,timeLanguage(),{seconds:true});
const displayDateTime=value=>SweetTime.formatDateTime(value,timeLanguage(),{seconds:true});
const $=id=>document.getElementById(id),form=$('tracking-form'),field=$('order-id'),button=$('check'),message=$('message'),result=$('result'),steps=$('steps');
const visuals={'جديد':['📝','استلمنا طلبك.','new'],'قيد التحضير':['👩‍🍳','بنجهّز طلبك.','preparing'],'جاهز':['📦','طلبك جاهز.','ready'],'تم التسليم':['✅','بالهنا والشفا!','delivered'],'ملغي':['✖️','الطلب ملغي.','cancelled']};
const stages=['جديد','قيد التحضير','جاهز','تم التسليم'];
function tokenFrom(value){value=value.trim();if(valid.test(value))return value.toLowerCase();try{const u=new URL(value,location.href);if(u.origin===location.origin&&u.pathname===location.pathname&&valid.test(u.hash.slice(1)))return u.hash.slice(1).toLowerCase()}catch(_){}return ''}let busy=false,tracked='',generation=0,trackedData=null,lastRefresh=null;
function clearResult(){result.hidden=true;steps.replaceChildren();trackedData=null;lastRefresh=null;const schedule=$('delivery-schedule');if(schedule)schedule.textContent=''}
function scheduleText(data){if(!data.delivery_date||!data.delivery_time)return '';const appointment=SweetTime.formatAppointment(data.delivery_date,data.delivery_time,timeLanguage());return appointment?'ميعاد التسليم: '+appointment:''}
function render(data,refreshAt){
 if(!data||typeof data.status!=='string'||(!stages.includes(data.status)&&data.status!=='ملغي')){clearResult();message.textContent='مش قادرين نلاقي الطلب. تأكد من رابط التتبع وحاول تاني.';return false}
 trackedData=data;lastRefresh=refreshAt||new Date();
 $('status').textContent=data.status;const visual=visuals[data.status];$('status-icon').textContent=visual[0];$('status-description').textContent=visual[1];result.dataset.state=visual[2];$('display-number').textContent=Number.isInteger(data.order_number)?'رقم الطلب: '+data.order_number:'';const dt=new Date(data.created_at);$('created').textContent=Number.isNaN(dt.getTime())?'':'تاريخ الطلب: '+displayDateTime(dt);const schedule=$('delivery-schedule');if(schedule)schedule.textContent=scheduleText(data);steps.replaceChildren();
 const list=data.status==='ملغي'?['ملغي']:stages,current=stages.indexOf(data.status);
 list.forEach((title,i)=>{const el=document.createElement('li');el.textContent=title;if(data.status==='ملغي')el.className='cancelled';else if(i<current)el.className='done';else if(i===current){el.className='current';el.setAttribute('aria-current','step')}steps.append(el)});
 result.hidden=false;message.textContent='آخر تحديث: '+displayTime(lastRefresh);return true;
}
async function check(){
 if(busy)return;const id=tokenFrom(digits(field.value));if(!id){generation++;tracked='';clearResult();message.textContent='افتح أو الصق رابط التتبع الخاص كاملًا.';return}
 busy=true;button.disabled=true;const mine=++generation;message.textContent='جاري البحث عن الطلب…';
 try{const data=await SweetBackend.call('/rest/v1/rpc/ss_track_order',{p_id:id});if(mine!==generation)return;if(render(data)){tracked=id;try{localStorage.setItem(key,id)}catch(_){}}else tracked=''}catch(_){if(mine===generation){clearResult();message.textContent='تعذر تحديث الحالة. تأكد من الاتصال وحاول تاني.'}}
 finally{busy=false;button.disabled=false}
}
form.addEventListener('submit',e=>{e.preventDefault();check()});field.addEventListener('input',()=>{generation++;tracked='';clearResult();message.textContent=''});
try{const fragment=typeof location!=='undefined'?location.hash.slice(1):'';const saved=localStorage.getItem(key);const initial=fragment?(valid.test(fragment)?fragment:''):(saved&&valid.test(saved)?saved:'');if(initial){field.value=initial;check()}}catch(_){}
setInterval(()=>{if(!document.hidden&&tracked&&tokenFrom(digits(field.value))===tracked)check()},15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&tracked)check()});
document.addEventListener('tracking-language-change',()=>{if(trackedData)render(trackedData,lastRefresh)});
})();
