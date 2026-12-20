(function(){
'use strict';
const key='ss_last_order_id',valid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const digits=s=>s.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=1776?1776:1632)));
const $=id=>document.getElementById(id),form=$('tracking-form'),field=$('order-id'),button=$('check'),message=$('message'),result=$('result'),steps=$('steps');
const stages=['جديد','قيد التحضير','جاهز','تم التسليم'];let busy=false,tracked='',generation=0;
function clearResult(){result.hidden=true;steps.replaceChildren()}
function render(data){
 if(!data||typeof data.status!=='string'||(!stages.includes(data.status)&&data.status!=='ملغي')){clearResult();message.textContent='مش قادرين نلاقي الطلب. تأكد من رقم الطلب وحاول تاني.';return false}
 $('status').textContent=data.status;const dt=new Date(data.created_at);$('created').textContent=Number.isNaN(dt.getTime())?'':'تاريخ الطلب: '+dt.toLocaleString('ar-EG');steps.replaceChildren();
 const list=data.status==='ملغي'?['ملغي']:stages,current=stages.indexOf(data.status);
 list.forEach((title,i)=>{const el=document.createElement('li');el.textContent=title;if(data.status==='ملغي')el.className='cancelled';else if(i<current)el.className='done';else if(i===current){el.className='current';el.setAttribute('aria-current','step')}steps.append(el)});
 result.hidden=false;message.textContent='آخر تحديث: '+new Date().toLocaleTimeString('ar-EG');return true;
}
async function check(){
 if(busy)return;const id=digits(field.value.trim()).toLowerCase();if(!valid.test(id)){generation++;tracked='';clearResult();message.textContent='اكتب رقم الطلب كاملًا زي ما ظهر بعد التأكيد.';return}
 busy=true;button.disabled=true;const mine=++generation;message.textContent='جاري البحث عن الطلب…';
 try{const data=await SweetBackend.call('/rest/v1/rpc/ss_track_order',{p_id:id});if(mine!==generation)return;if(render(data)){tracked=id;try{localStorage.setItem(key,id)}catch(_){}}else tracked=''}catch(_){if(mine===generation){clearResult();message.textContent='تعذر تحديث الحالة. تأكد من الاتصال وحاول تاني.'}}
 finally{busy=false;button.disabled=false}
}
form.addEventListener('submit',e=>{e.preventDefault();check()});field.addEventListener('input',()=>{generation++;tracked='';clearResult();message.textContent=''});
try{const saved=localStorage.getItem(key);if(saved&&valid.test(saved)){field.value=saved;check()}}catch(_){}
setInterval(()=>{if(!document.hidden&&tracked&&digits(field.value.trim()).toLowerCase()===tracked)check()},15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&tracked)check()});
})();
