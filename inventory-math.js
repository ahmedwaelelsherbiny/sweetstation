/* Client-side display helpers; the database remains authoritative for stock. */
(function(root){
'use strict';
// Accept only plain decimals, never locale/grouping or floating-point notation.
function decimal(value,maxPlaces=6){
 const text=String(value).trim();
 if(!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,6})?$/.test(text))throw new Error('Invalid quantity');
 const [whole,fraction='']=text.split('.');if(fraction.length>maxPlaces)throw new Error('Too many decimal places');
 return BigInt(whole)*1000000n+BigInt((fraction+'000000').slice(0,6));
}
function format(units){
 let n=BigInt(units),sign=n<0n?'-':'';if(n<0n)n=-n;
 const whole=n/1000000n,frac=String(n%1000000n).padStart(6,'0').replace(/0+$/,'');
 return sign+whole+(frac?'.'+frac:'');
}
function packageTotal(quantity,packageSize){
 const count=decimal(quantity,3),size=decimal(packageSize,3);if(count<=0n||size<=0n)throw new Error('Quantity must be positive');
 // Each input has at most three decimal places, so the product is exact at six.
 return format(count*size/1000000n);
}
root.InventoryMath={decimal,format,packageTotal};
})(typeof window==='undefined'?globalThis:window);
