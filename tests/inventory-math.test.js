const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx={};vm.runInNewContext(fs.readFileSync('inventory-math.js','utf8'),ctx);const m=ctx.InventoryMath;
test('package quantities are exact decimal arithmetic in the material base unit',()=>{assert.equal(m.packageTotal('2','1000'),'2000');assert.equal(m.packageTotal('0.125','2.5'),'0.3125');assert.equal(m.packageTotal('0.001','0.001'),'0.000001');assert.equal(m.packageTotal('100','0.125'),'12.5')});
test('quantity inputs reject ambiguous, unsafe or invalid values',()=>{for(const v of ['','-1','+1','1e3','Infinity','1,000','00','1.0000','1000000000','0'])assert.throws(()=>m.packageTotal(v,'1'));assert.throws(()=>m.packageTotal('1','0'))});
test('format handles fractional and negative stock without scientific notation',()=>{assert.equal(m.format(-1n),'-0.000001');assert.equal(m.format(1200000n),'1.2');assert.equal(m.format(0n),'0')});
