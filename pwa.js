(function(){
'use strict';
if('serviceWorker' in navigator && window.isSecureContext){navigator.serviceWorker.register('service-worker.js').catch(()=>{})}
const panel=document.getElementById('app-install');
if(!panel)return;
const title=panel.querySelector('h2'),description=panel.querySelector('.app-description'),button=panel.querySelector('button'),help=panel.querySelector('.app-help');
let promptEvent=null,helpShown=false,installed=false;
const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
function render(){
 const ar=document.documentElement.lang==='ar';
 panel.hidden=installed||standalone();
 title.textContent=ar?'ضيف Sweet Station لشاشتك':'Add Sweet Station to your home screen';
 description.textContent=ar?'افتح الموقع بسهولة زي التطبيق. الطلبات والإدارة محتاجين إنترنت.':'Open the site like an app. Orders and staff pages require internet.';
 button.textContent=ar?'إضافة للشاشة الرئيسية':'Add to home screen';
 help.textContent=!helpShown?'':ios?(ar?'افتح الموقع في Safari، اضغط مشاركة، ثم إضافة إلى الشاشة الرئيسية.':'Open this site in Safari, tap Share, then Add to Home Screen.'):(ar?'من قائمة المتصفح اختار تثبيت التطبيق أو إضافة إلى الشاشة الرئيسية، لو الخيار متاح.':'From your browser menu, choose Install app or Add to Home Screen if available.');
}
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();promptEvent=event});
window.addEventListener('appinstalled',()=>{promptEvent=null;installed=true;panel.hidden=true});
button.addEventListener('click',async()=>{
 if(promptEvent){const event=promptEvent;promptEvent=null;try{await event.prompt();await event.userChoice}catch(_){helpShown=true}render();return}
 helpShown=true;render();
});
new MutationObserver(render).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
render();
})();
