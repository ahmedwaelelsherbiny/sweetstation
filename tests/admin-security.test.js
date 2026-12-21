const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function setup(protocol='https:',pathname='/kitchen.html'){
 let now=0,next=1;const timers=new Map(),listeners={};const form={hidden:false,before(node){this.warning=node}};
 const document={getElementById:id=>id==='login-form'?form:null,createElement(tag){return {tag,children:[],textContent:'',setAttribute(){},append(...nodes){this.children.push(...nodes)}}},addEventListener:(n,f)=>listeners[n]=f,removeEventListener:(n,f)=>{if(listeners[n]===f)delete listeners[n]}};
 const window={location:{protocol,pathname}},Date={now:()=>now};const setTimeout=(f,ms)=>{const id=next++;timers.set(id,{f,ms});return id},clearTimeout=id=>timers.delete(id);
 vm.runInNewContext(fs.readFileSync('admin-security.js','utf8'),{window,document,Date,setTimeout,clearTimeout});return {window,form,listeners,timers,advance:n=>{now+=n}};
}
test('insecure admin hides sign-in and offers only a fixed HTTPS destination',()=>{const h=setup('http:','/sales.html');assert.equal(h.form.hidden,true);assert.equal(h.form.warning.children[1].href,'https://sweetstation.click/sales.html');assert.match(h.form.warning.textContent,/الاتصال الآمن/)});
test('secure admin keeps sign-in available',()=>{const h=setup();assert.equal(h.form.hidden,false);assert.equal(h.form.warning,undefined)});
test('idle lock expires even when browser timers were suspended',()=>{const h=setup();let locked=0;h.window.AdminSecurity.watchIdle(()=>locked++);h.advance(29*60*1000);h.listeners.pointerdown();h.advance(29*60*1000);h.listeners.visibilitychange();assert.equal(locked,0);h.advance(2*60*1000);h.listeners.visibilitychange();assert.equal(locked,1);assert.equal(h.listeners.pointerdown,undefined);assert.equal(h.timers.size,0)});
test('stop removes idle handlers without logging out',()=>{const h=setup();let locked=0;const stop=h.window.AdminSecurity.watchIdle(()=>locked++);stop();assert.equal(h.timers.size,0);assert.equal(h.listeners.keydown,undefined);assert.equal(locked,0)});
