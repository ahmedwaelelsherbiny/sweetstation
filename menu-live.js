// The menu is server-authoritative. A failed refresh disables new orders rather
// than showing stale availability or prices as current.
(function(){
'use strict';
const status=document.getElementById('catalog-status');
const baseline=P.map(p=>({name:p.n,description:p.d,image:p.i}));
let fetching=false, loaded=false;
P.forEach((p,i)=>{p.available=false;p.price_confirmed=i!==5;p.rich=false});
function valid(row){return row&&Number.isInteger(row.item_index)&&row.item_index>=0&&row.item_index<P.length&&typeof row.name_ar==='string'&&row.name_ar.length>0&&row.name_ar.length<=100&&typeof row.name_en==='string'&&row.name_en.length>0&&row.name_en.length<=100&&Number.isInteger(row.price)&&row.price>=0&&row.price<=100000&&typeof row.available==='boolean'&&typeof row.price_confirmed==='boolean'&&[row.description_ar,row.description_en].every(v=>v===null||(typeof v==='string'&&v.length<=500))&&(row.image_path===null||(typeof row.image_path==='string'&&/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(row.image_path)))}
async function refresh(){
 if(fetching)return;fetching=true;
 try{
  const rows=await SweetBackend.call('/rest/v1/rpc/ss_public_menu',{});
  if(!Array.isArray(rows)||rows.length!==P.length||!rows.every(valid)||new Set(rows.map(r=>r.item_index)).size!==P.length)throw new Error('Invalid menu');
  const base=SweetBackend.config().base;const firstLoad=!loaded;let changed=false;
  rows.forEach(r=>{const p=P[r.item_index],d=r.description_ar??baseline[r.item_index].description,image=r.image_path?base+'/storage/v1/object/public/menu-images/'+r.image_path:baseline[r.item_index].image; if(loaded&&(p.p!==r.price||p.available!==(r.available&&r.price_confirmed)||p.n!==r.name_ar||p.ne!==r.name_en||p.d!==d||p.i!==image))changed=true;
   p.n=p.b=r.name_ar;p.ne=r.name_en;p.d=d;p.p=r.price;p.available=r.available&&r.price_confirmed;p.price_confirmed=r.price_confirmed;
   p.editorial=r.item_index<8&&r.name_ar===baseline[r.item_index].name&&d===baseline[r.item_index].description;
   p.i=image;
   for(let i=E.length-1;i>=0;i--)if(E[i][0]===r.name_ar||(r.description_ar&&E[i][0]===r.description_ar))E.splice(i,1);
   E.push([r.name_ar,r.name_en]);if(r.description_ar&&r.description_en)E.push([r.description_ar,r.description_en]);
   if(!p.available&&Q[r.item_index]){Q[r.item_index]=0;changed=true}
  });
  E.sort((a,b)=>b[0].length-a[0].length);catalogReady=true;loaded=true;status.textContent=changed?'المنيو اتحدث، راجع السلة والأسعار قبل تأكيد الطلب.':'';draw();cart();if((firstLoad||changed)&&!pv.hidden)route();if(window.updateStoreTitle)window.updateStoreTitle();apply();
 }catch(_){catalogReady=false;status.textContent='تعذر تحميل المنيو. حدّث الصفحة وحاول تاني.';draw();if(!pv.hidden)route();apply()}
 finally{fetching=false}
}
refresh();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
if(typeof setInterval==='function')setInterval(()=>{if(!document.hidden)refresh()},60000);
})();
