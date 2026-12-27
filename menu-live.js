// The menu is server-authoritative. A failed refresh disables new orders rather
// than showing stale availability or prices as current. Staff-added products
// append to the local baseline, and the category filter follows live data.
(function(){
'use strict';
const status=document.getElementById('catalog-status');
const BASE=P.length;
const baseline=P.map(p=>({name:p.n,description:p.d,image:p.i}));
let fetching=false, loaded=false;
let syncedCats=["الكل",...new Set(P.map(p=>p.c).filter(Boolean))].join("\u0001");
P.forEach((p,i)=>{p.available=false;p.price_confirmed=i!==5;p.rich=false});
function valid(row,extended){
 const catOk=typeof row.category==='string'&&row.category.trim().length>=1&&row.category.length<=40;
 return row&&Number.isInteger(row.item_index)&&row.item_index>=0&&typeof row.name_ar==='string'&&row.name_ar.length>0&&row.name_ar.length<=100&&typeof row.name_en==='string'&&row.name_en.length>0&&row.name_en.length<=100&&Number.isInteger(row.price)&&row.price>=0&&row.price<=100000&&typeof row.available==='boolean'&&typeof row.price_confirmed==='boolean'&&[row.description_ar,row.description_en].every(v=>v===null||(typeof v==='string'&&v.length<=500))&&(row.image_path===null||(typeof row.image_path==='string'&&/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(row.image_path)))&&(catOk||(!extended&&row.category==null));
}
function syncCats(){
 const desired=["الكل",...new Set(P.map(p=>p.c).filter(Boolean))];
 const key=desired.join("\u0001");
 if(key===syncedCats)return;
 syncedCats=key;
 if(typeof CATS!=='undefined'&&Array.isArray(CATS)){CATS.length=0;for(const c of desired)CATS.push(c)}
 if(typeof document.querySelector!=='function')return;
 const aside=document.querySelector("aside");
 if(!aside)return;
 for(const b of aside.querySelectorAll("button"))b.remove();
 for(const c of desired){const b=document.createElement("button");b.textContent=c;b.dataset.c=c;b.onclick=()=>{cat=c;draw()};aside.append(b)}
 if(desired.indexOf(cat)===-1)cat="الكل";
 draw();
}
async function refresh(){
 if(fetching)return;fetching=true;
 try{
  const rows=await SweetBackend.call('/rest/v1/rpc/ss_public_menu',{});
  if(!Array.isArray(rows)||rows.length<BASE||!rows.every((r,i)=>r&&r.item_index===i)||!rows.every(r=>valid(r,r.item_index>=BASE)))throw new Error('Invalid menu');
  const base=SweetBackend.config().base;const firstLoad=!loaded;let changed=false;
  while(P.length>rows.length){P.pop();Q.pop();baseline.pop();if(loaded)changed=true}
  rows.forEach(r=>{
   if(r.item_index>=P.length){P.push({c:String(r.category).trim(),n:'',ne:'',b:'',d:'',p:0,i:'',available:false,price_confirmed:false,editorial:false,rich:false});Q.push(0);baseline.push({name:'',description:'',image:''});if(loaded)changed=true}
   const p=P[r.item_index],d=r.description_ar??baseline[r.item_index].description,image=r.image_path?base+'/storage/v1/object/public/menu-images/'+r.image_path:(baseline[r.item_index].image||(r.item_index>=BASE?'assets/products/product-placeholder.svg':'')); if(loaded&&(p.p!==r.price||p.available!==(r.available&&r.price_confirmed)||p.n!==r.name_ar||p.ne!==r.name_en||p.d!==d||p.i!==image))changed=true;
   p.n=p.b=r.name_ar;p.ne=r.name_en;p.d=d;p.p=r.price;p.available=r.available&&r.price_confirmed;p.price_confirmed=r.price_confirmed;
   if(r.category)p.c=String(r.category).trim();
   p.editorial=r.item_index<BASE&&r.item_index<8&&r.name_ar===baseline[r.item_index].name&&d===baseline[r.item_index].description;
   p.i=image;
   for(let i=E.length-1;i>=0;i--)if(E[i][0]===r.name_ar||(r.description_ar&&E[i][0]===r.description_ar))E.splice(i,1);
   E.push([r.name_ar,r.name_en]);if(r.description_ar&&r.description_en)E.push([r.description_ar,r.description_en]);
   if(!p.available&&Q[r.item_index]){Q[r.item_index]=0;changed=true}
  });
  E.sort((a,b)=>b[0].length-a[0].length);syncCats();catalogReady=true;loaded=true;status.textContent=changed?'المنيو اتحدث، راجع السلة والأسعار قبل تأكيد الطلب.':'';draw();cart();if((firstLoad||changed)&&!pv.hidden)route();if(window.updateStoreTitle)window.updateStoreTitle();apply();
 }catch(_){catalogReady=false;status.textContent='تعذر تحميل المنيو. حدّث الصفحة وحاول تاني.';draw();if(!pv.hidden)route();apply()}
 finally{fetching=false}
}
refresh();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
if(typeof setInterval==='function')setInterval(()=>{if(!document.hidden)refresh()},60000);
})();
