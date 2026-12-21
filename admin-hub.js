(function(){
'use strict';
const T=s=>typeof AdminI18n!=='undefined'?AdminI18n.t(s):s;
const $=id=>document.getElementById(id),form=$('login-form'),message=$('message');let busy=false,stopIdle=null,stopSession=null,epoch=0;
function logout(text){epoch++;AdminSession.clear();if(stopIdle)stopIdle();if(stopSession)stopSession();stopIdle=stopSession=null;$('dashboard').hidden=true;$('login').hidden=false;$('password').value='';message.textContent=text||''}
function enter(){if(stopIdle)stopIdle();if(stopSession)stopSession();$('login').hidden=true;$('dashboard').hidden=false;message.textContent='';stopIdle=AdminSecurity.watchIdle(()=>logout('تم تسجيل الخروج بعد 30 دقيقة من عدم النشاط.'));stopSession=AdminSession.watch()}
form.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;busy=true;const mine=++epoch;$('signin').disabled=true;message.textContent='جاري تسجيل الدخول…';try{await AdminSession.login($('email').value.trim(),$('password').value);$('password').value='';if(mine===epoch)enter()}catch(error){if(mine===epoch){$('password').value='';message.textContent=error.message||'تعذر تسجيل الدخول.'}}finally{busy=false;$('signin').disabled=false}});
$('logout').onclick=()=>logout('تم تسجيل الخروج.');
function sessionReady(){ $('session-loading').hidden=true }
AdminSession.get().then(async s=>{if(!s){sessionReady();$('login').hidden=false;return}const mine=epoch;const allowed=await SweetBackend.call('/rest/v1/rpc/ss_is_staff',{},s.access);if(mine!==epoch)return;sessionReady();if(allowed===true)enter();else logout('الحساب غير مصرح له بدخول الإدارة.')}).catch(()=>{sessionReady();$('login').hidden=false;message.textContent='تعذر استعادة الجلسة. حاول تسجيل الدخول.'});
})();
