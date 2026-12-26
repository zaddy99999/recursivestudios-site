/* Infinite zoom into a galaxy of stars shaped as a golden spiral. Raw WebGL, one fragment shader, GPU only (no CPU drawing path).

   The galaxy has four arms; each is the golden log spiral r = R0 * phi^(theta / 90deg), a quarter turn apart. That curve maps
   onto itself under "scale by phi + quarter turn about the pole", so the arms never move on screen while the zoom runs:
   the stars, the nebula and the dust lanes stream outward along them, and new ones keep resolving out of the core.
   Whatever depth you stop at, the core is again the same four-arm galaxy.

   Everything that belongs to the galaxy lives in log-polar cells (log_phi r, angle). The zoom is a plain shift of that
   grid, split into whole cells + fraction in doubles on the CPU, so z = 4000 is as exact as z = 0. Radial cell ids wrap every
   16 levels and the angular ones every turn: the picture at z and at z + 16 is the same picture, pixel for pixel.

   Depth layers (all procedural, none ever pops):
     far    faint field stars and a slow cool haze, zooming at a quarter of the galaxy's speed
     main   the galaxy: 4 octaves of arm stars (2 on phones), a sparse layer of bright stars with diffraction glints,
            nebula glow along the arms, dust lanes on their inner edge, a warm luminous core
     near   a few large out-of-focus bokeh stars passing the camera at more than twice the galaxy's speed
   The galaxy disc is inclined per story beat (an ellipse on screen); stars stay round.

   Public API (window.Spiral), unchanged for main.js:
     init(canvas) -> true/false      set up GL; false means no WebGL (caller shows the CSS fallback)
     state                           plain object of inputs, see defaults below
     frame(timeSec)                  draw one frame
     resize()                        re-read canvas size
     levelAt(xCss, yCss)             stable id of the screen region under a CSS pixel; feed it back as state.ptrG
     info()                          { scale, lite, width, height, ready, ... } for debugging / fps checks
     warm([now])                     pre-draw every look at 48 px so nothing is built on first use; warm(true) blocks until done

   The shader builds in the background (KHR_parallel_shader_compile) so init() returns at once; frame() draws nothing until the
   build lands, then fades the picture in. A frame asked for meanwhile is drawn as soon as it can be.
*/
(function () {
  'use strict';
  var PHI = 1.618033988749895, LNPHI = Math.log(PHI);
  var BG = [0.020, 0.023, 0.037];   // deep space, a breath of indigo (#05060a)

  var VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';

  var FRAG = [
    'precision highp float;',
    'uniform vec2 uRes;',      // drawing buffer size, px
    'uniform vec2 uPole;',     // galaxy centre, buffer px, origin bottom-left
    'uniform vec2 uPar;',      // pointer, -1..1
    'uniform vec2 uPersp;',    // perspective lean of the disc (near side larger)
    'uniform vec4 uT;',        // screen -> disc plane (inclination), column major
    'uniform vec4 uTi;',       // disc plane -> screen
    'uniform vec3 uZ;',        // fract(zoom), floor(zoom) mod 16, floor(zoom) mod 4
    'uniform vec4 uFarA;',     // far star layers: (radial shift fract, radial shift int, angular shift fract, angular shift int)
    'uniform vec4 uFarB;',
    'uniform vec4 uNear;',     // near bokeh layer, same packing
    'uniform float uTime;',
    'uniform float uTheme;',   // legacy: only lifts the core a little
    'uniform float uAccent;',  // 0..1 orange round the pole (CTA scene only)
    'uniform float uHotIdx;',  // which of the 4 arms a hovered row lights
    'uniform float uHotAmt;',
    'uniform vec2 uPtr;',      // pointer, buffer px
    'uniform float uPtrAmt;',
    'uniform float uQual;',    // 1 full, 0 lite
    'uniform float uPx;',      // device px per CSS px
    'uniform float uFlow;',    // twinkle and the slow breathing of the arms
    'uniform float uDepth;',   // strength of the far and near layers
    // art direction for the current story beat, blended on the CPU (see STAGES below)
    'uniform vec4 uSA;',       // arm contrast, arm width, nebula glow, four-tone arms
    'uniform vec4 uSB;',       // star gain, streak, far layer, near layer
    'uniform vec4 uSC;',       // core, wide haze, dust lanes, disc scale length (screen heights)
    'uniform vec4 uSD;',       // minor/major axis ratio of the disc on screen, star density, inter-arm stars, bright stars
    'uniform vec4 uMv;',       // camera speed 0..1, start-up fade, size unit (1 desktop .. 0.5 tall phone), unused
    'uniform vec4 uObj;',      // a DOM object seated in the scene: centre xy, half size, buffer px
    'uniform vec4 uObjP;',     // its corner radius px, amount 0..1
    'const float LNPHI=0.481211825059603;',
    'const float TAU=6.283185307179586;',
    'const float L0=0.38407207611400107;',    // the golden spiral through the golden-rectangle corners: log_phi(R0)
    'const float TH0T=-0.46310409;',          // its start angle, in turns
    'const vec2 FD=vec2(0.29290,0.95614);',   // flow direction of the zoom in (radial, tangential): along the spiral
    'const vec3 BG=vec3(' + BG.join(',') + ');',
    'const vec3 NEB=vec3(0.30,0.42,0.86);',   // the one cool hue
    'const vec3 WARM=vec3(1.0,0.90,0.76);',   // old stars, the core
    'const vec3 COOL=vec3(0.80,0.88,1.0);',   // young stars in the arms
    'const vec3 ORANGE=vec3(1.0,0.31,0.122);',

    'float gFs,gWob,gRl,gK,gKs,gW,gStk,gInter,gHot;vec2 gRh;',

    'float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*0.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}',
    'vec3 hash3(vec2 p){vec3 a=fract(vec3(p.xyx)*vec3(0.1031,0.1030,0.0973));a+=dot(a,a.yxz+33.33);return fract((a.xxy+a.yxx)*a.zyx);}',
    'float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);',
    ' return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y);}',

    // grid shift of a layer that zooms with the galaxy: dens cells per level, 13*dens cells per turn (square cells)
    'vec4 sh1(float dens){float a=(uZ.y+uZ.x)*dens,b=(uZ.z+uZ.x)*dens*3.25;return vec4(fract(a),floor(a),fract(b),floor(b));}',

    // value noise on the galaxy's own grid: flows with the zoom, wraps round the turn and every 16 levels
    'float lpn(vec2 lp,float dens,float seed){',
    ' float na=13.0*dens,per=16.0*dens;vec4 sh=sh1(dens);',
    ' vec2 g=vec2(lp.x*dens-sh.x,lp.y*na-sh.z);vec2 i=floor(g),f=g-i;f=f*f*(3.0-2.0*f);',
    ' float x0=mod(i.x-sh.y,per),x1=mod(x0+1.0,per),y0=mod(i.y-sh.w,na),y1=mod(y0+1.0,na);',
    ' return mix(mix(hash(vec2(x0,y0)+seed),hash(vec2(x1,y0)+seed),f.x),mix(hash(vec2(x0,y1)+seed),hash(vec2(x1,y1)+seed),f.x),f.y);}',

    // offset (radial, tangential px on the disc) -> px on screen, with the motion streak along the flow
    'vec2 toScr(vec2 q,float stk){',
    ' float al=dot(q,FD),ac=q.x*FD.y-q.y*FD.x;',
    ' q=FD*(al*stk)+vec2(FD.y,-FD.x)*ac;',
    ' vec2 v=gRh*q.x+vec2(-gRh.y,gRh.x)*q.y;',
    ' return vec2(uTi.x*v.x+uTi.z*v.y,uTi.y*v.x+uTi.w*v.y);}',

    // arm membership of a star, taken at its own centre so it is constant over its disc and for its whole life
    'vec2 armAt(vec2 e,float dens){',
    ' float A=4.0*(gFs-e.x/(4.0*dens)+e.y/(13.0*dens))+gWob;',
    ' float xc=fract(A)-0.5,kc=mod(floor(A),4.0);',
    ' float m=exp(-xc*xc/(gW*gW));',
    ' float tone=mix(1.0-0.50*mod(kc,2.0),kc<0.5?1.0:(kc<1.5?0.46:(kc<2.5?0.74:0.34)),uSA.w);',
    ' return vec2((gInter+(1.0-gInter)*m*tone)*(1.0+1.5*(1.0-step(0.5,abs(kc-uHotIdx)))*gHot*m),m);}',

    // one octave of galaxy stars: one star per cell, heavy-tailed brightness, resolved only once its cell is a few px wide
    'vec3 gstar(vec2 lp,float dens,float seed,float size,float gain){',
    ' float cpx=gRl/dens;',
    ' float lod=smoothstep(3.0*uPx,7.5*uPx,cpx*gKs);',
    ' if(lod<=0.0)return vec3(0.0);',
    ' float na=13.0*dens;vec4 sh=sh1(dens);',
    ' vec2 g=vec2(lp.x*dens-sh.x,lp.y*na-sh.z);vec2 id=floor(g),f=g-id;',
    ' id=vec2(mod(id.x-sh.y,16.0*dens),mod(id.y-sh.w,na));',
    ' vec3 h=hash3(id+seed);',
    ' vec2 e=f-(0.5+(h.xy-0.5)*0.62);',
    ' vec2 am=armAt(e,dens);',
    ' float b=h.z*h.z;b=b*b*h.z;',
    ' float rad=max(min(uPx*(0.66+1.55*b*size),0.21*cpx*gKs*mix(1.0,gStk,0.6)),0.80);',
    ' float ed=min(min(f.x,1.0-f.x),min(f.y,1.0-f.y));',
    ' vec2 s=toScr(e*cpx,gStk);float d2=dot(s,s);',
    ' float I=(0.20+0.80*b)*min(1.0,uPx*0.9)*exp(-d2/(rad*rad))+b*b*0.22*exp(-sqrt(d2)/(2.4*rad));',
    ' float tw=1.0-uFlow*0.34*(0.5+0.5*sin(uTime*(0.7+2.3*h.x)+h.y*40.0));',
    ' float pres=step(fract(h.z*17.31),uSD.y);',
    ' return mix(WARM,COOL,h.y*(0.35+0.65*am.y))*(I*am.x*lod*pres*tw*gain*smoothstep(0.0,0.10,ed));}',

    // the few bright ones: a hard core, a soft halo and a four-point diffraction glint
    'vec3 glint(vec2 lp){',
    ' float cpx=gRl*0.5;',
    ' float lod=smoothstep(34.0*uPx,80.0*uPx,cpx*gK);',
    ' if(lod<=0.0)return vec3(0.0);',
    ' vec4 sh=sh1(2.0);',
    ' vec2 g=vec2(lp.x*2.0-sh.x,lp.y*26.0-sh.z);vec2 id=floor(g),f=g-id;',
    ' id=vec2(mod(id.x-sh.y,32.0),mod(id.y-sh.w,26.0));',
    ' vec3 h=hash3(id+71.3);',
    ' vec2 e=f-(0.5+(h.xy-0.5)*0.36);',
    ' vec2 am=armAt(e,2.0);',
    ' float b=clamp((h.z-(1.0-0.42*uSD.w))/0.30,0.0,1.0);',
    ' if(b<=0.0)return vec3(0.0);',
    ' vec2 s=toScr(e*cpx,mix(1.0,gStk,0.5));vec2 as=abs(s);float dd=length(s);',
    ' float sz=uPx*(1.25+1.5*b);',
    ' float I=1.25*exp(-dd*dd/(sz*sz))+0.30*exp(-dd/(sz*2.4))+0.055*exp(-dd/(sz*8.0));',
    ' float len=uPx*(10.0+26.0*b),th=0.62*uPx;',
    ' I+=0.50*(exp(-as.y*as.y/(th*th)-as.x/len)+exp(-as.x*as.x/(th*th)-as.y/len));',
    ' float ed=min(min(f.x,1.0-f.x),min(f.y,1.0-f.y));',
    ' float tw=1.0-uFlow*0.22*(0.5+0.5*sin(uTime*(0.5+1.3*h.x)+h.y*40.0));',
    ' return mix(WARM,COOL,h.y)*(I*smoothstep(0.0,0.14,ed)*(0.35+0.65*am.x)*(0.5+0.5*b)*lod*tw);}',

    // free-standing layer (far field, near bokeh): its own zoom rate, shift split on the CPU
    'float fstar(vec2 lp,float rl,vec4 sh,float dens,float seed,float size,float capPx,float soft,float th){',
    ' float na=13.0*dens,cpx=rl/dens;',
    ' vec2 g=vec2(lp.x*dens-sh.x,lp.y*na-sh.z);vec2 id=floor(g),f=g-id;',
    ' id=vec2(mod(id.x-sh.y,4096.0),mod(id.y-sh.w,na));',
    ' vec3 h=hash3(id+seed);',
    ' float dpx=length(f-(0.5+(h.xy-0.5)*0.5))*cpx;',
    ' float rad=min(size*cpx,capPx)*(0.35+0.65*h.z);',
    ' float tw=1.0-uFlow*0.3*(0.5+0.5*sin(uTime*(0.6+h.x*1.7)+h.y*40.0));',
    ' float disc=mix(exp(-dpx*dpx/(rad*rad)),(1.0-smoothstep(rad*0.80,rad,dpx))*(0.62+0.38*smoothstep(rad*0.55,rad*0.86,dpx)),soft);',
    ' return step(th,fract(h.z*9.7))*disc*tw*h.z*smoothstep(5.0*uPx,20.0*uPx,cpx);}',

    'void main(){',
    ' vec2 fc=gl_FragCoord.xy;',
    ' float u=uPx,H=uRes.y,us=uMv.z;',
    // ---- camera: screen -> the galaxy's own plane. A lean in perspective (near side larger), then the inclination.
    ' vec2 ds=(fc-uPole)/H;',
    ' float den=clamp(1.0+dot(ds,uPersp+uPar*0.03),0.5,1.8);',
    ' vec2 a=(ds-uPar*0.012)/den;',
    ' vec2 d=vec2(uT.x*a.x+uT.z*a.y,uT.y*a.x+uT.w*a.y);',
    ' float r=max(length(d),1e-6);',
    ' float rpx=r*H*den;',                                    // px per radian of arc here (along the major axis)
    ' gK=uSD.x;gKs=sqrt(uSD.x);gRh=d/r;gRl=rpx*LNPHI;gW=uSA.y;gInter=uSD.z;gHot=uHotAmt;',
    ' gStk=1.0/(1.0+uSB.y+3.0*uMv.x);',
    ' vec2 lp=vec2(log(r)/LNPHI,atan(d.y,d.x)/TAU);',
    ' gFs=(lp.x-L0)*0.25-(lp.y-TH0T);',
    // the page chrome (wordmark, nav pill) sits in the top 64 CSS px: the picture dims under it
    ' float tm=mix(0.40,1.0,smoothstep(10.0*u,84.0*u,uRes.y-fc.y));',
    ' float dboost=1.0+0.7*uMv.x;',                           // depth layers lift while the camera moves
    ' float ptr=exp(-dot(fc-uPtr,fc-uPtr)/(uRes.y*uRes.y*0.017))*uPtrAmt;',

    // ---- the galaxy's gas: two octaves of noise that ride the zoom
    ' float nf=smoothstep(4.0*u,18.0*u,gRl*gK);',            // too fine to draw near the pole: melts into the core
    ' float n1=mix(0.5,lpn(lp,2.0,3.7),nf);',
    ' float n2=n1;',
    ' if(uQual>0.5)n2=mix(0.5,lpn(lp,5.0,11.1),smoothstep(10.0*u,40.0*u,gRl*gK));',
    ' gWob=(n1-0.5)*0.24;',
    ' float A=4.0*gFs+gWob;',
    ' float x=fract(A)-0.5,k=mod(floor(A),4.0);',
    ' float armP=exp(-x*x/(gW*gW));',
    ' float tone=mix(1.0-0.50*mod(k,2.0),k<0.5?1.0:(k<1.5?0.46:(k<2.5?0.74:0.34)),uSA.w);',
    ' float hotw=(1.0-step(0.5,abs(k-uHotIdx)))*uHotAmt;',
    ' float Rd=uSC.w;',
    ' float env=exp(-pow(r/Rd,1.5));',
    ' float inner=0.50+0.50*exp(-r/(Rd*0.5));',
    ' float breathe=1.0+0.07*uFlow*sin(uTime*0.21+lp.x*1.3);',
    ' float lane=exp(-(x+0.205)*(x+0.205)/0.0052)*smoothstep(0.22,0.62,n2)*uSC.z;',
    ' float glow=uSA.z*env*inner*nf*breathe*(0.060+armP*tone*uSA.x*(0.20+0.70*n2*n2)*(1.0+1.3*hotw));',
    ' glow*=1.0-0.82*lane;',
    ' glow+=ptr*armP*env*0.03;',

    // ---- stars
    ' vec3 st=gstar(lp,16.0,1.3,1.0,1.0)+gstar(lp,7.0,5.9,1.25,1.05)+glint(lp);',
    ' if(uQual>0.5)st+=gstar(lp,36.0,9.1,0.8,0.9)+gstar(lp,3.0,2.2,1.5,1.1);',
    ' st*=2.1*uSB.x*(0.07+0.93*exp(-pow(r/(Rd*1.3),1.5)))*(1.0-0.55*lane)*(1.0+1.9*ptr)*(0.62+0.38*gStk);',

    // ---- core: a hot nucleus, a bulge, and a wide soft haze. Unresolved stars, so it is warm.
    ' float rc=r/us;',
    ' float core=uSC.x*(1.0+0.12*uTheme)*(exp(-rc/0.010)*1.05+exp(-rc/0.036)*0.40+exp(-rc/0.13)*0.125)+uSC.y*exp(-rc/0.42)*0.055;',

    // ---- far layer: field stars and a slow haze, well behind the galaxy
    ' vec2 df=ds-uPar*0.004;float rf=length(df)+1e-6;',
    ' vec2 lf=vec2(log(rf)/LNPHI,atan(df.y,df.x)/TAU);float rlf=rf*H*LNPHI;',
    ' float far=fstar(lf,rlf,uFarA,5.0,3.1,0.06,1.15*u,0.0,0.30)*0.50;',
    ' if(uQual>0.5)far+=fstar(lf,rlf,uFarB,11.0,5.3,0.07,0.85*u,0.0,0.45)*0.34;',
    ' far*=uSB.z*uDepth*dboost*(1.0+1.2*ptr);',
    ' float fog=0.5;if(uQual>0.5)fog=vnoise((fc-uPole*0.35)/(H*0.36)+uPar*0.10+vec2(uTime*0.006,0.0));',
    ' fog=fog*fog*(0.018+0.016*uSB.z)*uDepth;',

    // ---- near layer: big out-of-focus stars passing the camera
    ' vec2 dn=ds-uPar*0.05;float rn=length(dn)+1e-6;',
    ' float bok=fstar(vec2(log(rn)/LNPHI,atan(dn.y,dn.x)/TAU),rn*H*LNPHI,uNear,1.0,11.7,0.20,58.0*u,1.0,0.50)',
    '   *smoothstep(0.10,0.45,rn)*uSB.w*uDepth*dboost;',

    // ---- light
    ' vec3 col=BG+NEB*fog;',
    ' col+=mix(NEB,WARM,0.10+0.75*exp(-r/(Rd*0.42)))*glow*tm;',
    ' col+=WARM*core*tm;',
    // the accent only ever appears round the pole, where the galaxy runs into the CTA button
    ' float acc=uAccent*exp(-rc*rc/0.016);',
    ' st=mix(st,ORANGE*dot(st,vec3(0.45)),acc*0.80);',
    ' col+=(st+vec3(0.86,0.90,1.0)*far)*tm;',
    ' col=mix(col,ORANGE*dot(col,vec3(0.5)),acc*0.35);',
    ' col+=ORANGE*uAccent*(exp(-rc*7.5)*0.15+exp(-rc*24.0)*0.12);',
    ' col+=vec3(0.78,0.84,1.0)*bok*0.085;',

    // ---- a DOM object seated in the scene: contact shadow thrown away from the core light, soft occlusion
    // all round it, a pool of haze behind it and a thin rim of light on the edge that faces the core
    ' if(uObjP.y>0.001){',
    '  vec2 pb=fc-uObj.xy;',
    '  vec2 away=normalize(uObj.xy-uPole+vec2(0.0,-0.35*H));',
    '  vec2 qo=abs(pb)-uObj.zw+uObjP.x;',
    '  float sd=length(max(qo,0.0))+min(max(qo.x,qo.y),0.0)-uObjP.x;',
    '  vec2 qs=abs(pb-away*0.022*H)-uObj.zw+uObjP.x;',
    '  float ss=max(length(max(qs,0.0))+min(max(qs.x,qs.y),0.0)-uObjP.x,0.0);',
    '  float occ=exp(-max(sd,0.0)/(0.008*H))*0.30+exp(-ss/(0.045*H))*0.22;',
    '  col+=mix(NEB,WARM,0.35)*exp(-max(sd,0.0)/(0.16*H))*0.085*uObjP.y;',
    '  col=mix(col,BG*0.45,clamp(occ,0.0,1.0)*uObjP.y);',
    '  vec2 nr=sign(pb)*normalize(max(qo,0.0)+1e-3);',
    '  float rim=(exp(-abs(sd-1.5*u)/(1.6*u))+0.22*exp(-max(sd,0.0)/(14.0*u)))*smoothstep(-0.5,0.9,dot(nr,-away))*step(0.0,sd);',
    '  col+=vec3(0.86,0.90,1.0)*rim*0.62*uObjP.y;',
    ' }',

    // vignette, soft shoulder, grain (the grain also dithers the gradients, so no banding)
    ' vec2 vv=(fc/uRes-0.5);vv.x*=uRes.x/uRes.y;',
    ' col*=1.0-0.55*smoothstep(0.35,1.15,length(vv));',
    ' col=1.0-exp(-col*1.55);',
    ' col+=(hash(fc+fract(uTime)*91.7)-0.5)*0.014;',
    ' gl_FragColor=vec4(mix(BG,col,uMv.y),1.0);',
    '}'
  ].join('\n');

  var UNIFORMS = ['uRes', 'uPole', 'uPar', 'uPersp', 'uT', 'uTi', 'uZ', 'uFarA', 'uFarB', 'uNear', 'uTime', 'uTheme', 'uAccent',
    'uHotIdx', 'uHotAmt', 'uPtr', 'uPtrAmt', 'uQual', 'uPx', 'uFlow', 'uDepth', 'uSA', 'uSB', 'uSC', 'uSD', 'uMv', 'uObj', 'uObjP'];

  // Art direction per story beat. state.stage (0..5, fractional mid-transition) blends between the columns.
  //            hero   dive   arms   work   Grail  core
  var STAGES = {
    armC:   [1.00,  0.85,  1.45,  0.42,  0.42,  0.90],   // contrast of the arms against the disc
    armW:   [0.170, 0.210, 0.125, 0.230, 0.230, 0.180],  // arm width (share of the gap to the next arm)
    glow:   [1.00,  0.80,  1.00,  0.62,  0.62,  1.05],   // nebula glow along the arms
    fam:    [0.00,  0.00,  1.00,  0.00,  0.00,  0.00],   // four arms as four tones
    stars:  [1.00,  1.00,  0.95,  0.62,  0.62,  1.25],   // star brightness
    streak: [0.00,  1.20,  0.00,  0.00,  0.00,  0.25],   // stars drawn out along the flow
    far:    [0.85,  1.00,  0.80,  0.60,  0.60,  0.95],   // far field
    near:   [0.45,  1.00,  0.55,  0.45,  0.45,  0.80],   // near bokeh
    core:   [1.00,  0.75,  0.85,  0.55,  0.55,  1.20],   // nucleus and bulge
    haze:   [0.25,  0.55,  0.40,  1.40,  1.40,  0.85],   // wide haze round the core
    lane:   [1.00,  0.80,  1.00,  0.45,  0.45,  0.80],   // dust lanes
    reach:  [0.78,  1.70,  1.00,  1.90,  1.90,  1.40],   // scale length of the disc (x the size unit, in screen heights)
    dens:   [0.88,  0.90,  0.85,  0.50,  0.50,  1.00],   // share of star cells that hold a star
    inter:  [0.10,  0.10,  0.05,  0.26,  0.26,  0.16],   // stars between the arms
    bright: [0.60,  0.50,  0.60,  0.30,  0.30,  0.80],   // how many bright glint stars
    // extra zoom per beat, so each rest pose shows different stars. Continuous and rising: the camera only ever moves inward.
    zoff:   [0.00,  1.35,  2.55,  4.00,  4.00,  4.00],
    axis:   [0.54,  0.40,  0.94,  0.80,  0.80,  1.00],   // minor/major axis of the disc on screen (1 = face on)
    ang:    [-0.42, 0.62,  0.10,  0.35, -0.30,  0.00],   // direction of the major axis, radians
    leanX:  [0.00, -0.14,  0.00,  0.00,  0.00,  0.00],   // perspective lean: one side of the disc comes toward the viewer
    leanY:  [0.00, -0.34,  0.00,  0.00,  0.00,  0.00]
  };
  var look = {};
  function stageLook() {
    var s = +state.stage || 0;
    s = s < 0 ? 0 : s > 5 ? 5 : s;
    var i = Math.min(4, Math.floor(s)), f = s - i;
    f = f * f * (3 - 2 * f);   // ease, so each beat rests at its own look and the blend has no corner
    for (var k in STAGES) look[k] = STAGES[k][i] + (STAGES[k][i + 1] - STAGES[k][i]) * f;
    return look;
  }

  var gl, prog, canvas, U = {}, hooked = false;
  // start-up: the shader builds on the driver's own thread where the browser allows it, so the page's intro never stalls on it
  var ready = false, par = null, vsh = null, fsh = null, readyAt = 0, lastT = 0, asked = false, warmAsked = false, warming = 0, ticking = false;
  var moveZ = null, moveT = 0, move = 0;   // camera speed, for the streaks and the depth layers
  // adaptive resolution
  var scale = 1, lite = false, frames = 0, acc = 0, last = 0, slow = 0, fast = 0, ups = 0;
  var MAX_PIXELS = 6.2e6;   // drawing-buffer cap; 2560x1440 at DPR 1 (3.7M) is under it, 4K and retina-5K are scaled

  var state = {
    z: 0,            // zoom in levels; +1 = phi times deeper and a quarter turn
    poleX: 0.7,      // galaxy centre as a fraction of the viewport, origin top-left
    poleY: 0.5,
    parX: 0, parY: 0,
    theme: 0,        // legacy (there is one dark theme now): 1 lifts the core by 12%, nothing else
    accent: 0,       // 0..1 brand orange in the stars and glow right round the pole
    hotIdx: 0, hotAmt: 0,     // which of the four arms (0..3) is lit, and how much
    ptrG: -9999, ptrAmt: 0,   // ptrG = levelAt(x, y) of the pointer; the stars round it brighten
    lite: false,
    flow: 1,         // optional: 0..1 twinkle and the slow breathing of the arms
    depth: 1,        // optional: 0..1 strength of the far field and the near bokeh
    wipe: 0,         // legacy, ignored
    stage: 0,        // optional: scroll position in story beats, 0 hero .. 5 CTA, fractional mid-transition (see STAGES)
    // optional: a DOM object to seat in the scene (contact shadow, occlusion, haze, rim light). CSS px, viewport coords.
    objX: 0, objY: 0, objW: 0, objH: 0,   // its box, top-left origin
    objR: 0,         // corner radius, CSS px
    objAmt: 0        // 0 = off .. 1 = fully seated
  };

  function fail() {
    console.error('Spiral: shader failed', vsh && gl.getShaderInfoLog(vsh), fsh && gl.getShaderInfoLog(fsh), prog && gl.getProgramInfoLog(prog));
    gl = null; ready = false;
    document.documentElement.classList.add('no-gl');   // same switch main.js throws when init() returns false
  }

  // Blocks until the program is linked (only when the caller needs it now), then wires it up.
  function finish() {
    if (ready || !gl) return ready;
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { fail(); return false; }
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    UNIFORMS.forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    ready = true; readyAt = performance.now();
    resize();
    return true;
  }

  // Waits for the background build without blocking a frame, then draws: warm-up first, then whatever was asked for meanwhile.
  function poll() {
    if (!gl || ready) return;
    if (!gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) { requestAnimationFrame(poll); return; }
    if (!finish()) return;
    if (warmAsked) warm();
    if (asked) frame(lastT);
    if (!ticking) { ticking = true; requestAnimationFrame(fadeTick); }
  }
  // If nobody is driving frames (the static page draws once), keep drawing until the start-up fade has finished.
  var seen = 0;
  function fadeTick() {
    if (!gl || !ready) { ticking = false; return; }
    if (seen === drawn) frame(lastT);
    seen = drawn;
    if (performance.now() - readyAt < FADE_MS + 50) requestAnimationFrame(fadeTick); else ticking = false;
  }
  var drawn = 0, FADE_MS = 420;

  function init(cv) {
    canvas = cv; ready = false; par = null;
    try {
      gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' }) ||
           canvas.getContext('experimental-webgl');
    } catch (e) { gl = null; }
    if (!gl) return false;
    var hp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    if (!hp || hp.precision < 16) { gl = null; return false; }
    par = gl.getExtension('KHR_parallel_shader_compile');
    vsh = gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(vsh, VERT); gl.compileShader(vsh);
    fsh = gl.createShader(gl.FRAGMENT_SHADER); gl.shaderSource(fsh, FRAG); gl.compileShader(fsh);
    prog = gl.createProgram();
    gl.attachShader(prog, vsh); gl.attachShader(prog, fsh); gl.linkProgram(prog);
    if (!hooked) {
      hooked = true;
      canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); });
      canvas.addEventListener('webglcontextrestored', function () { init(canvas); });
    }
    gl.clearColor(BG[0], BG[1], BG[2], 1); gl.clear(gl.COLOR_BUFFER_BIT);
    if (par && window.requestAnimationFrame) { requestAnimationFrame(poll); return true; }   // builds in the background
    if (!finish()) return false;
    readyAt = -1e9;   // built up front: nothing to fade in
    return true;
  }

  function dpr() {
    var d = Math.min(window.devicePixelRatio || 1, state.lite ? 1.5 : 2);
    var px = canvas.clientWidth * canvas.clientHeight * d * d;
    if (px > MAX_PIXELS) d *= Math.sqrt(MAX_PIXELS / px);
    return d * scale;
  }

  function resize() {
    if (!gl || !canvas) return;
    var k = dpr();
    var w = Math.max(2, Math.round(canvas.clientWidth * k));
    var h = Math.max(2, Math.round(canvas.clientHeight * k));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
  }

  // Adaptive resolution: hold 60 fps by shedding pixels, never by dropping frames.
  // Steps down after two slow windows in a row; steps back up (at most twice) after a long fast stretch.
  function adapt() {
    var now = performance.now(), dt = now - last;
    last = now;
    if (dt > 0 && dt < 100) { acc += dt; frames++; }   // ignore tab switches and one-off hitches
    if (frames < 45) return;
    var avg = acc / frames; frames = 0; acc = 0;
    if (avg > 20.5) { fast = 0; slow++; } else { slow = 0; fast = avg < 17.4 ? fast + 1 : 0; }
    if (slow >= 2 && scale > 0.5) {
      slow = 0; scale = Math.max(0.5, scale * 0.84); if (scale < 0.62) lite = true; resize();
    } else if (fast >= 10 && scale < 1 && ups < 2) {
      fast = 0; ups++; scale = Math.min(1, scale / 0.84); if (scale >= 0.62) lite = false; resize();
    }
  }

  function pmod(a, n) { return ((a % n) + n) % n; }

  // Shift of a free layer, split into whole cells and the fraction in doubles so the shader never sees a big float.
  function layerShift(loc, z, rate, offset, dens) {
    var zr = z * rate + offset, na = 13 * dens;
    var a = zr * dens, ai = Math.floor(a);
    var b = zr * 0.25 * na, bi = Math.floor(b);
    gl.uniform4f(loc, a - ai, pmod(ai, 4096), b - bi, pmod(bi, na));
  }

  var PQ = 512;   // pointer regions per axis (levelAt)

  function frame(t) {
    if (!gl) return;
    if (!warming) { lastT = t; if (!ready) { asked = true; return; } adapt(); drawn++; }
    var w = canvas.width, h = canvas.height, s = state;
    var px = h / Math.max(1, canvas.clientHeight), cw = canvas.clientWidth, chh = Math.max(1, canvas.clientHeight);
    if (warming) { w = h = warming; px = 1; }   // warm-up draws a tiny corner; the next real frame covers it
    var L = stageLook();
    var z = (+s.z || 0) + L.zoff, zi = Math.floor(z);
    // camera speed in levels per second, eased: stars streak and the depth layers lift while the zoom is moving
    if (!warming) {
      var dts = t - moveT;
      if (moveZ !== null && dts > 0.004 && dts < 0.2) {
        var sp = Math.min(1, Math.abs(z - moveZ) / dts / 2.6);
        move += (sp - move) * (1 - Math.exp(-dts * (sp > move ? 9 : 2.5)));
      } else if (dts >= 0.2 || dts < 0) move = 0;
      if (dts !== 0) { moveZ = z; moveT = t; }
    }
    var small = Math.min(1, Math.max(0, (900 - cw) / 500));
    // size unit: on a tall phone the galaxy has half the room (the copy holds the lower half)
    var unit = Math.min(1, Math.max(0.5, cw / chh * 0.62));
    var fade = Math.min(1, Math.max(0, (performance.now() - readyAt) / FADE_MS));
    var parX = +s.parX || 0, parY = +s.parY || 0;
    // inclination: the disc's major axis lies along `ang`; the minor axis is squeezed by `axis`. The pointer rocks it a little.
    var ang = L.ang + parX * 0.05, ax = Math.min(1, Math.max(0.3, L.axis + parY * 0.03));
    var c = Math.cos(ang), sn = Math.sin(ang), ik = 1 / ax;
    gl.viewport(0, 0, w, h);
    gl.uniform2f(U.uRes, w, h);
    gl.uniform4f(U.uT, c * c + sn * sn * ik, c * sn * (1 - ik), c * sn * (1 - ik), sn * sn + c * c * ik);
    gl.uniform4f(U.uTi, c * c + sn * sn * ax, c * sn * (1 - ax), c * sn * (1 - ax), sn * sn + c * c * ax);
    gl.uniform2f(U.uPersp, L.leanX, L.leanY);
    gl.uniform4f(U.uSA, L.armC, L.armW, L.glow * (1 + 0.25 * small), L.fam);
    gl.uniform4f(U.uSB, L.stars * (1 + 0.15 * small), L.streak, L.far, L.near);
    gl.uniform4f(U.uSC, L.core, L.haze, L.lane, L.reach * 0.52 * unit * (1 + 0.30 * small));
    gl.uniform4f(U.uSD, ax, L.dens, L.inter, L.bright);
    gl.uniform4f(U.uMv, warming ? 1 : move, warming ? 1 : fade * fade * (3 - 2 * fade), unit, 0);
    var oa = Math.min(1, Math.max(0, +s.objAmt || 0)), ow = (+s.objW || 0) * 0.5 * px, oh = (+s.objH || 0) * 0.5 * px;
    if (ow < 1 || oh < 1) oa = 0;
    gl.uniform4f(U.uObj, (+s.objX || 0) * px + ow, h - (+s.objY || 0) * px - oh, ow, oh);
    gl.uniform4f(U.uObjP, Math.min((+s.objR || 0) * px, ow, oh), oa, 0, 0);
    gl.uniform2f(U.uPole, s.poleX * w, (1 - s.poleY) * h);
    gl.uniform2f(U.uPar, parX, -parY);
    gl.uniform3f(U.uZ, z - zi, pmod(zi, 16), pmod(zi, 4));
    layerShift(U.uFarA, z, 0.25, 0, 5);       // far field: a quarter of the galaxy's speed
    layerShift(U.uFarB, z, 0.34, 2.9, 11);
    layerShift(U.uNear, z, 2.2, 7.3, 1);      // near bokeh: more than twice the galaxy's speed
    gl.uniform1f(U.uTime, t % 3600);
    gl.uniform1f(U.uTheme, Math.min(1, Math.max(0, +s.theme || 0)));
    gl.uniform1f(U.uAccent, Math.min(1, Math.max(0, +s.accent || 0)));
    gl.uniform1f(U.uHotIdx, pmod(Math.round(+s.hotIdx || 0), 4));
    gl.uniform1f(U.uHotAmt, +s.hotAmt || 0);
    var pg = +s.ptrG, pa = +s.ptrAmt || 0;
    if (!(pg >= 0)) { pg = 0; pa = 0; }
    gl.uniform2f(U.uPtr, ((pg % PQ) + 0.5) / PQ * w, (1 - (Math.floor(pg / PQ) + 0.5) / PQ) * h);
    gl.uniform1f(U.uPtrAmt, pa);
    gl.uniform1f(U.uQual, (s.lite || lite) ? 0 : 1);
    gl.uniform1f(U.uPx, px);
    gl.uniform1f(U.uFlow, s.flow == null ? 1 : s.flow);
    gl.uniform1f(U.uDepth, s.depth == null ? 1 : s.depth);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Warm-up: draw one tiny frame for every look the page will ever ask for (each beat and the blends between, accent, a seated
  // object, hover, pointer, full and lite), so anything a driver builds on first use is built during the intro.
  // warm() never blocks while the shader is still building: it runs the moment the build lands. warm(true) waits for it.
  // Returns the ms it took, or 0 if it was deferred or there is no GL.
  function warm(now) {
    if (!gl) return 0;
    if (!ready) { if (now) { if (!finish()) return 0; readyAt = -1e9; } else { warmAsked = true; return 0; } }
    warmAsked = false;
    var t0 = performance.now(), keep = {}, k, px = new Uint8Array(4), s = state;
    for (k in s) keep[k] = s[k];
    warming = 48;
    s.poleX = 0.5; s.poleY = 0.5; s.parX = 0.2; s.parY = -0.2; s.flow = 1; s.depth = 1;
    s.objX = 4; s.objY = 4; s.objW = 18; s.objH = 14; s.objR = 3; s.hotIdx = 1; s.ptrG = PQ * 256 + 256;
    for (var q = 0; q < 2; q++) {
      s.lite = q === 1;
      for (var i = 0; i <= 10; i++) {
        var on = i & 1;
        s.stage = i * 0.5; s.z = i * 2 + 0.37; s.theme = on;
        s.accent = on; s.objAmt = on; s.hotAmt = on; s.ptrAmt = on;
        frame(3 + i * 0.1); s.accent = 1 - on; s.objAmt = 1 - on; s.hotAmt = 1 - on; s.ptrAmt = 1 - on; frame(3.05 + i * 0.1);
      }
    }
    gl.finish(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // make the driver actually run them now
    warming = 0;
    for (k in keep) s[k] = keep[k];
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return performance.now() - t0;
  }

  // Stable id of the screen region under a CSS pixel (a 512 x 512 grid over the viewport). The pointer highlight follows it.
  function levelAt(xCss, yCss) {
    var W = window.innerWidth || 1, H = window.innerHeight || 1;
    var ix = Math.min(PQ - 1, Math.max(0, Math.floor(xCss / W * PQ)));
    var iy = Math.min(PQ - 1, Math.max(0, Math.floor(yCss / H * PQ)));
    return iy * PQ + ix;
  }

  function info() {
    return { scale: scale, lite: lite || !!state.lite, stage: +state.stage || 0, width: canvas ? canvas.width : 0, height: canvas ? canvas.height : 0,
      ready: ready, move: move, zoff: stageLook().zoff, bg: '#05060a' };
  }

  window.Spiral = { init: init, state: state, frame: frame, resize: resize, levelAt: levelAt, info: info, warm: warm, PHI: PHI };
})();
