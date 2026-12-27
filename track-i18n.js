(function(){
'use strict';
const translations={
 'افتح رابط التتبع الخاص اللي ظهر بعد التأكيد أو الصقه هنا. احتفظ بالرابط ومتشاركوش مع حد.':'Open your private tracking link from the confirmation or paste it here. Keep the link private.',
 'رابط التتبع الخاص':'Private tracking link', 'رقم الطلب: ':'Order number: ',
 'لو طلبت من نفس المتصفح، بنحاول نعرض آخر طلب محفوظ على الجهاز. لو الرابط ضاع، تواصل مع المحل برقم الطلب.':'We try to show the last order saved in this browser. If you lose your link, contact the shop with your order number.',
 'استلمنا طلبك.':'We received your order.', 'بنجهّز طلبك.':'We are preparing your order.', 'طلبك جاهز.':'Your order is ready.', 'بالهنا والشفا!':'Enjoy!', 'الطلب ملغي.':'The order was cancelled.',
 'افتح أو الصق رابط التتبع الخاص كاملًا.':'Open or paste the complete private tracking link.',
 'تابع طلبك':'Track your order', 'العودة للموقع ←':'← Back to the store',
 'من مطبخنا لحد عندك':'From our kitchen to you', 'طلبك وصل لفين؟':'Where is your order?',
 'اكتب رقم الطلب اللي ظهر لك بعد التأكيد. الرقم بيفتح حالة الطلب، فاحتفظ بيه ومتشاركوش مع حد.':'Enter the order number shown after confirmation. It gives access to the order status, so keep it private.',
 'رقم الطلب':'Order number', 'متابعة الطلب':'Track order', 'الحالة الحالية':'Current status',
 'الحالة بتتحدث كل 15 ثانية والصفحة مفتوحة. تأكيد الدفع والتحويلات بيتم يدويًا من المحل.':'The status updates every 15 seconds while this page is open. Payments and transfers are confirmed manually by the shop.',
 'لو كنت طلبت من نفس المتصفح، بنحاول نعرض آخر رقم طلب محفوظ على الجهاز. لو مسحت بيانات المتصفح، استخدم الرقم اللي احتفظت بيه.':'If you ordered in this browser, we try to show the last order number saved on this device. If you cleared browser data, use your saved order number.',
 'جديد':'New', 'قيد التحضير':'In preparation', 'جاهز':'Ready', 'تم التسليم':'Delivered', 'ملغي':'Cancelled',
 'تاريخ الطلب: ':'Order date: ', 'ميعاد التسليم: ':'Delivery appointment: ', 'آخر تحديث: ':'Last updated: ',
 'مش قادرين نلاقي الطلب. تأكد من رابط التتبع وحاول تاني.':'We could not find the order. Check your private link and try again.',
 'اكتب رقم الطلب كاملًا زي ما ظهر بعد التأكيد.':'Enter the complete order number shown after confirmation.',
 'جاري البحث عن الطلب…':'Looking up your order…',
 'تعذر تحديث الحالة. تأكد من الاتصال وحاول تاني.':'Could not update the status. Check your connection and try again.'
};
const entries=Object.entries(translations).sort((a,b)=>b[0].length-a[0].length),button=document.getElementById('tracking-language');
let english=true;try{english=JSON.parse(localStorage.getItem('ssl'))!==false}catch(_){}
function translate(s){return entries.reduce((v,[ar,en])=>v.split(ar).join(en),s)}
function update(node,key){if(node[key]!==node['_translated_'+key])node['_original_'+key]=node[key];const original=node['_original_'+key]||'';const value=english?translate(original):original;node['_translated_'+key]=value;if(node[key]!==value)node[key]=value}
function apply(){document.documentElement.lang=english?'en':'ar';document.documentElement.dir=english?'ltr':'rtl';document.title=english?'Track your order | Sweet Station':'تابع طلبك | Sweet Station';const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let node;while(node=walker.nextNode())if(node.parentNode!==button&&node.parentNode.tagName!=='SCRIPT')update(node,'nodeValue');document.querySelectorAll('input[placeholder]').forEach(el=>update(el,'placeholder'));const label=english?'العربية':'English';if(button.textContent!==label)button.textContent=label;button.setAttribute('aria-label',english?'Switch to Arabic':'Switch to English')}
button.onclick=()=>{english=!english;try{localStorage.setItem('ssl',JSON.stringify(english))}catch(_){}apply();document.dispatchEvent(new Event('tracking-language-change'))};apply();document.dispatchEvent(new Event('tracking-language-change'));new MutationObserver(apply).observe(document.body,{childList:true,subtree:true,characterData:true});
})();
