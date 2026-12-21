// The print preview is a separate scroll surface; freeze the page beneath it.
(function(root){
'use strict';
let saved=null;
function lock(){
 if(saved)return;
 const s=document.body.style;
 saved={x:root.scrollX,y:root.scrollY,position:s.position,top:s.top,left:s.left,right:s.right,width:s.width,overflow:s.overflow};
 s.position='fixed';s.top=-saved.y+'px';s.left=-saved.x+'px';s.right='0';s.width='100%';s.overflow='hidden';
 document.documentElement.classList.add('admin-overlay-open');
}
function unlock(){
 if(!saved)return;
 const old=saved;saved=null;const s=document.body.style;
 for(const key of ['position','top','left','right','width','overflow'])s[key]=old[key];
 document.documentElement.classList.remove('admin-overlay-open');
 const html=document.documentElement,behavior=html.style.scrollBehavior;
 html.style.scrollBehavior='auto';root.scrollTo(old.x,old.y);html.style.scrollBehavior=behavior;
}
root.AdminScroll={lock,unlock};
})(window);
