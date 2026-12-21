(function(root){
'use strict';
// Refuse to collect credentials when the page itself was served over HTTP.
if(root.location.protocol!=='https:'){
 const form=document.getElementById('login-form');if(form){form.hidden=true;const warning=document.createElement('p');warning.className='secure-warning';warning.setAttribute('role','alert');warning.textContent='الدخول متاح من الاتصال الآمن فقط. افتح الرابط الآمن قبل كتابة كلمة السر.';const link=document.createElement('a');const page=['admin.html','expenses.html','sales.html','menu-admin.html','recipes.html','kitchen.html'].find(name=>root.location.pathname.endsWith('/'+name))||'kitchen.html';link.href='https://sweetstation.click/'+page;link.textContent='فتح صفحة الإدارة الآمنة';warning.append(document.createElement('br'),link);form.before(warning)}
}
// This is a local screen lock, not server-side token revocation.
root.AdminSecurity={watchIdle(onTimeout){
 const limit=30*60*1000;let last=Date.now(),timer,stopped=false;
 function stop(){if(stopped)return;stopped=true;clearTimeout(timer);document.removeEventListener('pointerdown',activity);document.removeEventListener('keydown',activity);document.removeEventListener('visibilitychange',check)}
 function check(){if(stopped)return;const left=limit-(Date.now()-last);if(left<=0){stop();onTimeout();return}clearTimeout(timer);timer=setTimeout(check,left)}
 function activity(){if(stopped)return;if(Date.now()-last>=limit){stop();onTimeout();return}last=Date.now();if(root.AdminSession)root.AdminSession.touch();check()}
 document.addEventListener('pointerdown',activity);document.addEventListener('keydown',activity);document.addEventListener('visibilitychange',check);check();return stop;
}};
})(window);
