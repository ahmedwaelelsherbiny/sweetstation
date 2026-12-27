(function(){
'use strict';
const SHEET_ID='10D5LGcPna915soHYVHQ-qYGeNzkIlrjejqm90OgnFUI';
const SCOPE='https://www.googleapis.com/auth/spreadsheets';
const BASE='https://sheets.googleapis.com/v4/spreadsheets/'+SHEET_ID+'/values/';
const $=id=>document.getElementById(id);
const displayTime=value=>SweetTime.formatTime(value,'ar',{seconds:true});
const displayDateString=value=>SweetTime.formatDateString(value,'ar',{seconds:true});
const ui={login:$('login'),dashboard:$('dashboard'),client:$('client'),signin:$('signin'),logout:$('logout'),refresh:$('refresh'),root:$('orders'),message:$('message'),count:$('active-count')};
const next={'جديد':'قيد التحضير','قيد التحضير':'جاهز','جاهز':'تم التسليم'};
let accessToken='',expiresAt=0,epoch=0,busy=false,rows=[],filter='active',controller=null;
try{ui.client.value=localStorage.getItem('sweetstation_oauth_client_id')||''}catch(_e){}
function status(text,isError=false){ui.message.textContent=text;ui.message.classList.toggle('error',isError)}
function node(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function loggedOut(message){epoch++;if(controller)controller.abort();controller=null;accessToken='';expiresAt=0;busy=false;rows=[];ui.root.replaceChildren();ui.dashboard.hidden=true;ui.login.hidden=false;ui.refresh.disabled=false;ui.signin.disabled=false;status(message||'')}
function fail(err,requestEpoch){if(requestEpoch!==epoch)return;busy=false;ui.refresh.disabled=false;if(err&&err.auth){loggedOut('انتهت الجلسة أو أُلغيت الصلاحية. سجل الدخول مرة أخرى.');return}status(((err&&err.message)||'حدث خطأ. راجع الاتصال وحاول مرة أخرى.')+' البيانات المعروضة قديمة؛ اضغط تحديث قبل أي تغيير.',true)}
async function api(path,options={}){
 if(!accessToken||Date.now()>=expiresAt){const e=new Error('انتهت جلسة الدخول.');e.auth=true;throw e}
 const res=await fetch(BASE+path,{...options,headers:{Authorization:'Bearer '+accessToken,...(options.headers||{})},signal:controller.signal});
 if(res.status===401){const e=new Error('انتهت جلسة الدخول.');e.auth=true;throw e}
 if(!res.ok){if(res.status===403)throw new Error('الوصول مرفوض. تأكد من مشاركة الشيت مع حسابك وتفعيل Google Sheets API والموافقة على الصلاحيات.');throw new Error('تعذر الاتصال بالشيت (رمز '+res.status+').')}
 return res.json();
}
async function getValues(){const result=await api(encodeURIComponent("'Sheet1'!A:N")+'?valueRenderOption=FORMATTED_VALUE');return result.values||[]}
function setBusy(value){busy=value;ui.refresh.disabled=value;ui.root.querySelectorAll('button').forEach(b=>b.disabled=value)}
async function load(){
 if(!accessToken||busy)return;const mine=epoch;controller=new AbortController();setBusy(true);status('جاري تحديث الطلبات…');
 try{const values=await getValues();if(mine!==epoch)return;rows=KitchenCore.parseSheet(values);render();status('آخر تحديث: '+displayTime(new Date()));setBusy(false)}catch(e){fail(e,mine)}
}
async function update(row,order,payment){
 if(busy||!accessToken)return;
 try{KitchenCore.validateUpdate(order,payment)}catch(e){status(e.message,true);return}
 const mine=epoch;controller=new AbortController();setBusy(true);status('جاري التحقق وحفظ الحالة…');
 try{
   const values=await getValues();if(mine!==epoch)return;
   const rowNumber=KitchenCore.findUnchanged(values,row.cells);
   const range=encodeURIComponent("'Sheet1'!M"+rowNumber+':N'+rowNumber);
   await api(range+'?valueInputOption=RAW',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({majorDimension:'ROWS',values:[[order,payment]]})});
   if(mine!==epoch)return;setBusy(false);await load();
 }catch(e){fail(e,mine)}
}
function render(){
 ui.root.replaceChildren();
 const active=rows.filter(r=>!['تم التسليم','ملغي'].includes(r.cells[12]));ui.count.textContent='('+active.length+')';
 const visible=filter==='active'?active:rows;
 if(!visible.length){ui.root.append(node('div','empty','مفيش طلبات هنا حاليًا.'));return}
 visible.forEach(row=>{const r=row.cells,card=node('article','card'),top=node('div','cardtop'),id=node('div');id.append(node('strong','',r[0]),node('div','date',displayDateString(r[1])));top.append(id,node('span','badge'+(r[12]==='جاهز'?' ready':''),r[12]||'حالة غير معروفة'));card.append(top);
 const info=node('div','details');info.append(node('div','items',r[7]),node('p','',r[2]+' · '+r[3]),node('p','',r[4]+(r[5]?' · '+r[5]:'')),node('p','total','الإجمالي: '+r[10]+' ج.م (التوصيل '+r[9]+')'),node('p','','الدفع: '+r[6]+' · '+r[13]));if(r[11])info.append(node('p','notes','ملاحظات: '+r[11]));card.append(info);
 const actions=node('div','actions');
 if(next[r[12]]){const b=node('button','primary','نقل إلى: '+next[r[12]]);b.onclick=()=>update(row,next[r[12]],r[13]);actions.append(b)}
 if(['غير مدفوع','بانتظار المراجعة'].includes(r[13])&&r[12]!=='ملغي'){const b=node('button','','تأكيد الدفع');b.onclick=()=>{if(confirm('هل تأكدت من استلام الدفع لهذا الطلب؟'))update(row,r[12],'مدفوع')};actions.append(b)}
 if(['جديد','قيد التحضير','جاهز'].includes(r[12])){const b=node('button','','إلغاء الطلب');b.onclick=()=>{if(confirm('هل تريد إلغاء هذا الطلب؟'))update(row,'ملغي',r[13])};actions.append(b)}
 card.append(actions);ui.root.append(card)});
}
ui.signin.onclick=()=>{
 const id=ui.client.value.trim();
 if(!/^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$/.test(id)){status('اكتب Google OAuth Client ID صحيحًا. لا تكتب كلمة سر أو Client Secret.',true);return}
 if(!window.google||!google.accounts||!google.accounts.oauth2){status('تعذر تحميل تسجيل دخول Google. تحقق من الاتصال أو مانع الإعلانات وحاول مرة أخرى.',true);return}
 try{localStorage.setItem('sweetstation_oauth_client_id',id)}catch(_e){}
 const mine=++epoch;ui.signin.disabled=true;status('افتح نافذة Google وأكمل تسجيل الدخول…');
 try{const client=google.accounts.oauth2.initTokenClient({client_id:id,scope:SCOPE,callback:response=>{
   if(mine!==epoch)return;ui.signin.disabled=false;
   if(response.error||!response.access_token){status('تعذر تسجيل الدخول أو لم يتم منح الصلاحيات.',true);return}
   accessToken=response.access_token;expiresAt=Date.now()+Math.max(0,Number(response.expires_in||0)-30)*1000;
   if(!expiresAt||expiresAt<=Date.now()){loggedOut('تعذر بدء جلسة Google. حاول مرة أخرى.');return}
   ui.login.hidden=true;ui.dashboard.hidden=false;load();
 },error_callback:()=>{if(mine!==epoch)return;ui.signin.disabled=false;status('لم تكتمل نافذة تسجيل الدخول. تحقق من النوافذ المنبثقة وحاول مجددًا.',true)}});client.requestAccessToken()}
 catch(_e){ui.signin.disabled=false;status('تعذر بدء تسجيل الدخول. تأكد من إعداد Client ID ومصدر الموقع.',true)}
};
ui.logout.onclick=()=>loggedOut('تم الخروج من اللوحة على هذا المتصفح.');ui.refresh.onclick=load;
document.querySelectorAll('.filter').forEach(button=>button.onclick=()=>{filter=button.dataset.filter;document.querySelectorAll('.filter').forEach(b=>{b.classList.toggle('selected',b===button);b.setAttribute('aria-pressed',String(b===button))});render()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&accessToken)load()});
setInterval(()=>{if(!document.hidden&&accessToken)load()},20000);
})();
