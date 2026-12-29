D=/private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5
rm -rf /private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5/mesure; cp -R /private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5/sain /private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5/mesure
python3 - <<'P'
import re
C='/private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5/mesure/src/core/'
def wrap(f,names):
    s=open(C+f,encoding='utf8').read()
    s+="\nconst __t=(n:string,f:any)=>(...a:any[])=>{const t=performance.now();try{return f(...a)}finally{const m=((globalThis as any).TEMPS??={});const d=performance.now()-t;(m[n]??=[]).push(d)}};\n"
    for n in names:
        s,k=re.subn(r'(export )?function '+n+r'\b',r'function __'+n,s,count=1); assert k,n
        s+=f"export const {n}: typeof __{n} = __t('{n}', __{n});\n"
    open(C+f,'w',encoding='utf8').write(s)
wrap('crime/emergency.ts',['callEmergency','stepEmergency','drive'])
wrap('crime/bases.ts',['comeFromBase','fieldOf','prepareBases'])
wrap('crime/actors.ts',['spawnActor','spawnAboard'])
wrap('crime/tow.ts',['comeCloser','stepWrecks'])
wrap('traffic/calls.ts',['stopsNear','launch'])
wrap('world/sector.ts',['nearestBase'])
P
