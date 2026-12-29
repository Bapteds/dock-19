import {load} from './harness.mjs';
globalThis.Path2D=class{addPath(){}};globalThis.window??=globalThis;globalThis.addEventListener??=()=>{};globalThis.matchMedia??=()=>({matches:false,addEventListener(){}});
for(const f of process.argv.slice(2)){const {L,close}=await load();try{await L(f);console.log('ok',f);}catch(e){console.log('ECHEC',f,e.message.split('\n')[0]);}await close();}
