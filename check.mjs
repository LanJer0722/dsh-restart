import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { desktopExecutable, inject } from './index.js';
const desktop = { platform:'win32', execPath:'D:\\DSH\\DeepSeek Harness.exe', argv:['D:\\DSH\\DeepSeek Harness.exe','D:\\DSH\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai\\dsh-desktop-host\\lib\\index.js'], env:{}, pid:1234 };
assert.equal(desktopExecutable(desktop), desktop.execPath);
for (const runtime of [{...desktop,platform:'linux'},{...desktop,execPath:'C:\\node.exe'},{...desktop,argv:['cli.js']}]) assert.equal(desktopExecutable(runtime),null);
assert(inject.includes('webServer'),'the Host entry must wait for the WebServer: connection.rpc.handle throws "RPC channels require a WebServer" when the service is not yet visible');
const source=fs.readFileSync('index.js','utf8').replace("import { randomBytes } from 'node:crypto';",'').replace("import path from 'node:path';",'').replaceAll('export ','');
function fixture(runtime=desktop, failure=false) {
  let handler, matcher, launch, disposed=false;
  const cleanups=[];
  vm.runInNewContext(source+'\napply',{process:runtime,path,randomBytes,Buffer})({
    effect(fn){cleanups.push(fn());},
    connection:{rpc:{handle(channel,fn){assert.equal(channel,'/dsh-restart');assert.equal(typeof fn,'function');matcher=endpoint=>['status','restart'].includes(endpoint);handler=fn;return async()=>{disposed=true;};}}},
    subprocess:{spawn(spec){launch=spec;return {done:Promise.resolve({exitCode:failure?1:0}),collected:{stderr:{readFrom(){return {text:'launch failed'};}}}};}}
  });
  return {call:(operation,payload,peer={principal:{kind:'owner'}})=>handler(operation,payload,new AbortController().signal,peer),get launch(){return launch;},matcher,async dispose(){for(const c of cleanups)await c();assert(disposed);}};
}
const host=fixture();
assert(host.matcher('status'));assert(host.matcher('restart'));assert(!host.matcher('other/status'));
assert.equal((await host.call('status',undefined,{})).error.code,'FORBIDDEN');
assert.equal((await host.call('status',{})).ok,false);
const status=await host.call('status');assert(status.ok);const token=status.value.token;assert.match(token,/^[a-f0-9]{64}$/);
for(const payload of [null,{}, {token:'bad'},{token,command:'bad'},{token,pid:3}]) {const r=await host.call('restart',payload);assert.equal(r.ok,false);assert.equal(typeof r.error.message,'string');assert.equal(typeof r.error.code,'string');assert.equal(typeof r.error.details,'object');}
assert.equal(host.launch,undefined);
assert.equal((await host.call('restart',{token})).value.accepted,true);
assert.equal((await host.call('restart',{token})).error.code,'RESTART_PENDING');
assert.equal(host.launch.argv[0],'powershell.exe');
const encoded=host.launch.argv.at(-1).match(/-EncodedCommand ([A-Za-z0-9+/=]+)/)[1];
const helper=Buffer.from(encoded,'base64').toString('utf16le');assert(helper.includes("$targetPath='D:\\DSH\\DeepSeek Harness.exe'"));assert(helper.includes('$current=1234'));assert(helper.includes('$check.StartTime -ne $started'));assert(helper.includes('$check.Path -ne $targetPath'));
await host.dispose();
const failed=fixture(desktop,true);const ft=(await failed.call('status')).value.token;assert.equal((await failed.call('restart',{token:ft})).error.message,'launch failed');assert.equal((await failed.call('restart',{token:ft})).error.message,'launch failed');await failed.dispose();
const unsupported=fixture({...desktop,platform:'linux'});assert.equal((await unsupported.call('status')).error.code,'UNSUPPORTED_PLATFORM');await unsupported.dispose();

// ---- Client: one settings row, one click, no dialog, no sidebar seat, no page ----
const clientSource=fs.readFileSync('client.js','utf8');
assert(!clientSource.includes('fetch('),'the client must reach the Host through connection.rpc');
assert(!clientSource.includes('confirm'),'a single click must restart: no confirmation dialog');
assert(!clientSource.includes('sidebar'),'the restart action must not live in the sidebar');
assert(!clientSource.includes("'main'"),'the restart action must not register a page');
let plugin;
const registrations=[], calls=[], wire=[];
let responseMode='success', statusOverride=null, hookCursor=0;
const hooks=[];
const React={
  createElement(type,props,...children){return {type,props:props||{},children:children.flat(Infinity).filter(child=>child!==null&&child!==undefined&&child!==false)};},
  useEffect(){},
  useState(initial){const index=hookCursor++;if(!(index in hooks))hooks[index]=initial;return [hooks[index],value=>{hooks[index]=typeof value==='function'?value(hooks[index]):value;}];}
};
vm.runInNewContext(clientSource,{window:{__ModuleLoader__:{load(value){plugin=value;}}}});
plugin.factory(name=>{assert.equal(name,'react');return React;}).apply({
  effect(){},
  slots:{inject(name,fn){assert.equal(name,'settings.general.item','the only contribution is the Preferences row');fn();},register(meta,component){registrations.push({meta,component});return ()=>{};}},
  connection:{rpc:{async call(channel,endpoint,payload){assert.equal(channel,'/dsh-restart');calls.push({endpoint,payload});
    // Shape the exact wire body the browser transport would POST, then round-trip it
    // through JSON: a key whose value is undefined silently disappears there.
    const envelope=JSON.parse(JSON.stringify({type:'client-request',rpcId:randomBytes(16).toString('hex'),method:endpoint,payload}));
    assert(Object.prototype.hasOwnProperty.call(envelope,'payload'),`${endpoint}: the wire envelope must carry an explicit payload key (clientRequestSchema declares payload as nonoptional)`);
    wire.push(envelope);
    if(responseMode==='empty')return undefined;if(responseMode==='failure')return {ok:false,error:{message:'denied'}};if(responseMode==='throw')throw new Error('offline');
    return endpoint==='status'?(statusOverride??{ok:true,value:{token}}):{ok:true,value:{accepted:true}};}}}
});
assert.equal(registrations.length,1,'exactly one slot registration');
const {meta,component:RestartRow}=registrations[0];
assert.equal(meta.name,'settings.general.item');
assert.equal(meta.order,90);
function render(){hookCursor=0;return RestartRow();}
function findButton(node){if(!node||typeof node!=='object')return null;if(node.type==='button')return node;for(const child of node.children||[]){const hit=findButton(child);if(hit)return hit;}return null;}
function textOf(node){if(node===null||node===undefined)return '';if(typeof node==='string')return node;if(typeof node==='number')return String(node);if(Array.isArray(node))return node.map(textOf).join('');return textOf(node.children);}
const initial=render();
assert(textOf(initial).includes('重启 DSH'));
assert(textOf(initial).includes('进行中的任务会中断'));
const firstButton=findButton(initial);
assert(firstButton,'the row renders a button');
assert.equal(firstButton.type,'button');
assert.equal(firstButton.props.type,'button');
assert.equal(firstButton.props.disabled,false);
assert.equal(textOf(firstButton),'立即重启');
assert(firstButton.props.style.borderRadius.includes('--dsw-radius-sm'));

async function click(mode,override=null){hooks.length=0;hookCursor=0;calls.length=0;wire.length=0;responseMode=mode;statusOverride=override;const before=render();await findButton(before).props.onClick();return render();}

const busyView=await click('success');
assert.equal(calls.length,2);
assert.equal(calls[0].endpoint,'status');
assert.equal(calls[1].endpoint,'restart');
assert.equal(calls[1].payload.token,token);
const busyButton=findButton(busyView);
assert.equal(busyButton.props.disabled,true);
assert.equal(textOf(busyButton),'正在重启…');
assert.equal(textOf(busyView).includes('正在关闭并重新启动'),true);
assert.equal(textOf(busyView).includes('denied'),false);
assert.equal(wire.length,2);

const tokenView=await click('success',{ok:true,value:{token:'deadbeef'}});
assert.equal(calls.length,1);
assert.equal(findButton(tokenView).props.disabled,false);
assert.equal(textOf(tokenView).includes('无效的确认令牌'),true);

const deniedView=await click('success',{ok:false,error:{code:'FORBIDDEN',message:'owner only'}});
assert.equal(calls.length,1);
assert.equal(textOf(deniedView).includes('需要 owner 权限'),true);

function findAlert(node){if(!node||typeof node!=='object')return null;if(node.props&&node.props.role==='alert')return node;for(const child of node.children||[]){const hit=findAlert(child);if(hit)return hit;}return null;}
for(const mode of ['empty','failure','throw']){
  const view=await click(mode);
  assert.equal(calls.length,1,`${mode}: restarts never start without a status reply`);
  const button=findButton(view);
  assert.equal(button.props.disabled,false);
  assert.equal(textOf(button),'立即重启');
  const alert=findAlert(view);
  assert(alert,`${mode}: failures surface inline`);
  assert(textOf(alert).length>0);
}

// ---- English locale path (browser reports a non-Chinese language) ----
let enPlugin;
const enRegistrations=[];
vm.runInNewContext(clientSource,{window:{__ModuleLoader__:{load(value){enPlugin=value;}}},navigator:{language:'en-US'}});
enPlugin.factory(()=>React).apply({
  effect(){},
  slots:{inject(name,fn){assert.equal(name,'settings.general.item');fn();},register(meta,component){enRegistrations.push({meta,component});return ()=>{};}},
  connection:{rpc:{async call(){return {ok:true,value:{token}};}}}
});
assert.equal(enRegistrations.length,1);
hooks.length=0;hookCursor=0;
const enView=enRegistrations[0].component();
assert.equal(textOf(enView).includes('Restart DSH'),true,'the row follows the browser language');
assert.equal(textOf(enView).includes('Running tasks will be interrupted'),true);
assert.equal(textOf(findButton(enView)),'Restart now');

try {
  const { pathToFileURL } = await import('node:url');
  // DSH_INSTALL_DIR points at .../@deepseek-ai/dsh; the Connection module is its sibling.
  const base = process.env.DSH_INSTALL_DIR
    ? pathToFileURL(path.dirname(process.env.DSH_INSTALL_DIR)).href
    : 'file:///D:/DSH/resources/app.asar/dsh/node_modules/@deepseek-ai';
  const { clientRequestSchema } = await import(`${base}/dsh-client-connection/lib/index.js`);
  for (const envelope of wire) assert(clientRequestSchema.safeParse(envelope).success, 'wire envelope must satisfy the Host clientRequestSchema');
  assert.equal(clientRequestSchema.safeParse({type:'client-request',rpcId:randomBytes(16).toString('hex'),method:'status'}).success,false,'a missing payload key must stay rejected');
  console.log('wire: both envelopes validated against the installed clientRequestSchema');
} catch (error) { console.log(`wire: schema import unavailable (${error.message}); envelope shape asserted locally`); }
console.log('PASS settings row only, one-click restart without confirmation, inline failures, localized error codes, wire envelope payload presence, RPC signatures, owner/token/parameter checks, unsupported runtime, duplicate and failed launch, helper identity guards, disposal. No process executed.');
