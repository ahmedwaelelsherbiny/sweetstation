(function(root){
'use strict';
// Per-tab storage survives navigation and reload, not closing the tab. Passwords are never stored.
const key='sweetstation_admin_session_v1', idle=30*60*1000;
let pending=null;
function read(){try{return JSON.parse(sessionStorage.getItem(key)||'null')}catch(_){return null}}
function clear(){try{sessionStorage.removeItem(key)}catch(_){}}
function save(auth){if(!auth||typeof auth.access_token!=='string'||typeof auth.refresh_token!=='string'||!Number.isFinite(auth.expires_in)||auth.expires_in<=30)throw Error('تعذر بدء الجلسة.');const s={access:auth.access_token,refresh:auth.refresh_token,expires:Date.now()+(auth.expires_in-30)*1000,last:Date.now()};sessionStorage.setItem(key,JSON.stringify(s));return s}
function current(){const s=read();if(!s||typeof s.access!=='string'||typeof s.refresh!=='string'||!Number.isFinite(s.expires)||!Number.isFinite(s.last)||Date.now()-s.last>=idle){clear();return null}return s}
function touch(){const s=current();if(s){s.last=Date.now();sessionStorage.setItem(key,JSON.stringify(s))}}
async function get(){const s=current();if(!s)return null;if(Date.now()<s.expires)return s;if(!pending)pending=(async()=>{try{const a=await SweetBackend.call('/auth/v1/token?grant_type=refresh_token',{refresh_token:s.refresh});const still=current();if(!still||still.refresh!==s.refresh)return null;const refreshed=save(a);refreshed.last=still.last;sessionStorage.setItem(key,JSON.stringify(refreshed));return refreshed}catch(e){if(e.status===400||e.status===401)clear();throw e}finally{pending=null}})();return pending}
async function login(email,password){const a=await SweetBackend.call('/auth/v1/token?grant_type=password',{email,password});if(!a||typeof a.access_token!=='string')throw Error('تعذر بدء الجلسة.');const allowed=await SweetBackend.call('/rest/v1/rpc/ss_is_staff',{},a.access_token);if(allowed!==true)throw Error('الحساب غير مصرح له بدخول الإدارة.');return save(a)}
function watch(onUpdate){let timer,stopped=false;async function run(){if(stopped)return;try{const s=await get();if(stopped||!s)return;if(onUpdate)onUpdate(s);timer=setTimeout(run,Math.max(1000,s.expires-Date.now()+50))}catch(_){if(!stopped)timer=setTimeout(run,30000)}}run();return ()=>{stopped=true;clearTimeout(timer)}}
root.AdminSession={get,login,save,clear,touch,watch};
})(window);
