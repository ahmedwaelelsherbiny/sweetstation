(function(){
'use strict';
const STORAGE='sweetstation_kitchen_demo_v1', SESSION='sweetstation_kitchen_demo_session_v1';
const $=id=>document.getElementById(id), login=$('login'),dashboard=$('dashboard'),root=$('orders'),message=$('message');
const initial=[
 {id:'تجريبي ١٠١',time:'من ٥ دقائق',items:'تيراميسو كلاسيك × ١\nميني كوكيز × ١',type:'توصيل · المنصورة',notes:'ملاحظات تجريبية',total:'١٤٠ ج.م',status:'جديد'},
 {id:'تجريبي ١٠٢',time:'من ١٥ دقيقة',items:'تشيز كيك بلوبيري × ٢',type:'توصيل · المنصورة',notes:'',total:'٢١٠ ج.م',status:'قيد التحضير'},
 {id:'تجريبي ١٠٣',time:'من ٢٥ دقيقة',items:'كوكي باي بالشوكولاتة × ١',type:'توصيل · المنصورة',notes:'',total:'٩٠ ج.م',status:'جاهز'}
];
const next={'جديد':'قيد التحضير','قيد التحضير':'جاهز','جاهز':'تم التسليم'};
let rows=initial.map(x=>({...x})),filter='active',storageAvailable=true;
function read(){try{const raw=localStorage.getItem(STORAGE);if(raw){const v=JSON.parse(raw);if(Array.isArray(v)&&v.every(r=>r&&typeof r.id==='string'&&typeof r.status==='string'))rows=v}}catch(_e){storageAvailable=false}}
function save(){try{localStorage.setItem(STORAGE,JSON.stringify(rows))}catch(_e){storageAvailable=false}if(!storageAvailable)message.textContent='التخزين غير متاح؛ التغييرات مؤقتة وتختفي عند إغلاق الصفحة.'}
function element(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function loggedIn(value){login.hidden=value;dashboard.hidden=!value;$('password').value='';if(value)render()}
function render(){
 const counts={'جديد':0,'قيد التحضير':0,'جاهز':0,'تم التسليم':0};rows.forEach(r=>{if(Object.hasOwn(counts,r.status))counts[r.status]++});
 $('count-new').textContent=counts['جديد'];$('count-progress').textContent=counts['قيد التحضير'];$('count-ready').textContent=counts['جاهز'];$('count-done').textContent=counts['تم التسليم'];
 root.replaceChildren();const visible=rows.filter(r=>filter==='all'||!['تم التسليم','ملغي'].includes(r.status));
 if(!visible.length){root.append(element('div','empty','مفيش طلبات حالية. جرّب تضيف طلب تجريبي.'));return}
 visible.forEach(r=>{const card=element('article','card'),top=element('div','cardtop'),info=element('div');info.append(element('strong','',r.id),element('div','date',r.time));top.append(info,element('span','badge'+(r.status==='جاهز'?' ready':r.status==='تم التسليم'?' done-badge':''),r.status));card.append(top);
 const details=element('div','details');details.append(element('div','demo-details','طلب تجريبي · بيانات وهمية'),element('div','items',r.items),element('p','',r.type),element('p','total','الإجمالي التجريبي: '+r.total));if(r.notes)details.append(element('p','notes',r.notes));card.append(details);
 const actions=element('div','actions');if(next[r.status]){const b=element('button','primary demo-action','نقل إلى: '+next[r.status]);b.type='button';b.onclick=()=>{r.status=next[r.status];save();render()};actions.append(b)}card.append(actions);root.append(card)})
}
$('login-form').addEventListener('submit',e=>{e.preventDefault();if($('user').value.trim()==='admin'&&$('password').value==='admin'){try{sessionStorage.setItem(SESSION,'yes')}catch(_e){}message.textContent='';loggedIn(true)}else message.textContent='بيانات الدخول غير صحيحة. للتجربة استخدم admin / admin.'});
$('logout').onclick=()=>{try{sessionStorage.removeItem(SESSION)}catch(_e){}message.textContent='';loggedIn(false)};
document.querySelectorAll('.filter').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;document.querySelectorAll('.filter').forEach(x=>{x.classList.toggle('selected',x===b);x.setAttribute('aria-pressed',String(x===b))});render()});
$('add-example').onclick=()=>{rows.unshift({id:'تجريبي '+String(Date.now()).slice(-5),time:'دلوقتي',items:'ليوبارد تيراميسو × ١',type:'توصيل · المنصورة',notes:'طلب وهمي للتجربة',total:'٢٧٠ ج.م',status:'جديد'});filter='active';document.querySelectorAll('.filter').forEach(b=>{const active=b.dataset.filter==='active';b.classList.toggle('selected',active);b.setAttribute('aria-pressed',String(active))});save();render()};
$('reset').onclick=()=>{if(!confirm('إعادة تعيين الطلبات التجريبية على هذا الجهاز؟'))return;rows=initial.map(x=>({...x}));save();render()};
window.addEventListener('storage',e=>{if(e.key===STORAGE){rows=initial.map(x=>({...x}));read();if(!dashboard.hidden)render()}});
read();try{loggedIn(sessionStorage.getItem(SESSION)==='yes')}catch(_e){loggedIn(false)}
})();
