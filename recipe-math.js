(function(root){
'use strict';
const decimal=/^(?:\d{1,5}(?:\.\d{1,3})?|\.\d{1,3})$/;
function parse(value,min,max){const s=String(value).trim();if(!decimal.test(s))return null;const n=Number(s);return Number.isFinite(n)&&n>=min&&n<=max?n:null}
function scale(parts,base,target){const b=parse(base,0.01,1000),t=parse(target,0.01,1000);if(!b||!t||!Array.isArray(parts)||!parts.length||parts.length>50)throw Error('أدخل عددًا صحيحًا أو عشريًا من 0.01 إلى 1000.');return parts.map(p=>{const n=parse(p.amount,0.001,10000);if(!n||typeof p.name!=='string'||typeof p.unit!=='string')throw Error('بيانات المكونات غير صالحة.');const result=n*t/b;return{name:p.name,unit:p.unit,amount:result}})}
function format(n){if(n>0&&n<0.000001)return '<0.000001';return Number(n.toFixed(6)).toLocaleString('en-US',{useGrouping:false,maximumFractionDigits:6})}
root.RecipeMath={parse,scale,format};
})(typeof window==='undefined'?globalThis:window);
