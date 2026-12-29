// ov.mjs : w=guetteurs g=garnison r=renfort v=vagues z=zone
const S={};const add=(k,w,g,r,v,z)=>S[k]={watch:w,gang:g,reinforcement:r,reinforcementWaves:v,zone:z};
const c=(gc,t,m,b)=>({garde_corps:gc,...(t&&{tireur:t}),...(m&&{mitrailleur:m}),...(b&&{[b]:1})}),q=(s,t,gc,b)=>({soldat:s,...(t&&{tireur:t}),...(gc&&{garde_corps:gc}),...(b&&{[b]:1})});
export {S,add,c,q};
