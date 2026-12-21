// Keep the page behind the cart still, including in mobile Safari. The cart
// remains the only scrolling surface and its previous page position is restored.
(function(){
'use strict';
const dialog=document.getElementById('d');
if(!dialog||typeof dialog.showModal!=='function')return;
const show=dialog.showModal.bind(dialog);
let saved=null;
function lock(){
 if(saved)return;
 const body=document.body,style=body.style;
 saved={x:window.scrollX,y:window.scrollY,position:style.position,top:style.top,left:style.left,right:style.right,width:style.width,overflow:style.overflow};
 style.position='fixed';style.top=-saved.y+'px';style.left=-saved.x+'px';style.right='0';style.width='100%';style.overflow='hidden';
 document.documentElement.classList.add('cart-open');
}
function unlock(){
 if(!saved||dialog.open)return;
 const old=saved; saved=null;const style=document.body.style;
 for(const key of ['position','top','left','right','width','overflow'])style[key]=old[key];
 document.documentElement.classList.remove('cart-open');
 // Avoid an animated jump if the store uses smooth scrolling.
 const root=document.documentElement,behavior=root.style.scrollBehavior;
 root.style.scrollBehavior='auto';window.scrollTo(old.x,old.y);root.style.scrollBehavior=behavior;
}
dialog.showModal=function(){
 if(dialog.open)return show();
 lock();try{return show()}catch(error){unlock();throw error}
};
dialog.addEventListener('close',unlock);
})();
