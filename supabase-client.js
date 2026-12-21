(function(root){
'use strict';
function config(){
 const c=root.SWEETSTATION_CONFIG||{},key=String(c.supabaseAnonKey||'').trim();let url;
 try{url=new URL(String(c.supabaseUrl||'').trim())}catch(_){throw new Error('نظام الطلبات لسه غير مهيأ. تواصل مع المحل على واتساب.')}
 if(url.protocol!=='https:'||!/^([a-z0-9-]+)\.supabase\.co$/.test(url.hostname)||url.username||url.password||url.port||url.pathname!=='/'||url.search||url.hash||!key||key.startsWith('sb_secret_'))throw new Error('إعداد نظام الطلبات غير صحيح. تواصل مع المحل على واتساب.');
 // Reject the known privileged legacy JWT role; this is not a substitute for protecting secrets.
 if(key.split('.').length===3){try{const payload=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(payload.role==='service_role')throw new Error('secret')}catch(e){if(e.message==='secret')throw new Error('ممنوع استخدام مفتاح الخدمة السري في الموقع.') }}
 return {base:url.origin,key};
}
async function call(path,body,token){
 if(root.location&&root.location.protocol!=='https:')throw new Error('افتح الموقع باستخدام HTTPS الآمن قبل تسجيل الدخول أو إرسال البيانات.');
 const c=config();const response=await fetch(c.base+path,{method:'POST',headers:{apikey:c.key,Authorization:'Bearer '+(token||c.key),'Content-Type':'application/json'},body:JSON.stringify(body)});
 let result;try{result=await response.json()}catch(_){result=null}
 if(!response.ok){const error=new Error((result&&(result.message||result.error_description))||'تعذر الاتصال بالخدمة. حاول مرة أخرى.');error.status=response.status;throw error}
 return result;
}
root.SweetBackend={config,call};
})(window);
