// Colours are art-directed directly in display space. The reflection target uses
// the same transfer function as the main view so there is only one conversion.
export const vertex=`
attribute float kind;
attribute vec3 color;
varying vec3 P,N,C;
varying vec2 U;
varying float K;
void main(){
  #ifdef USE_INSTANCING
    P=(instanceMatrix*vec4(position,1.)).xyz;
    C=instanceColor;K=0.;
    mat3 basis=mat3(instanceMatrix);
    N=basis*(normal/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2])));
  #else
    P=(modelMatrix*vec4(position,1.)).xyz;
    C=color;K=kind;N=mat3(modelMatrix)*normal;
  #endif
  U=uv;
  gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
}`
const shared=`
uniform sampler2D noiseMap;
uniform float clock;
float hash(vec2 x){
  vec3 p=fract(x.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float n(vec2 p){return texture2D(noiseMap,p/256.).x;}
float cloud(vec2 p){
  return n(p)*.48+n(p*2.1)*.26+n(p*4.6)*.16+n(p*9.2)*.07+n(p*17.)*.03;
}
const vec3 sun=vec3(-.811,.118,-.572);
vec3 air(vec3 col,float d,vec3 dir){
  float f=1.-exp(-d*.0016);
  vec3 tint=mix(vec3(.43,.55,.71),vec3(1.,.66,.49),pow(max(0.,dot(dir,sun)),6.)*.85);
  return mix(col,tint,min(.81,f*.87));
}
vec3 finish(vec3 col){
  float grain=hash(gl_FragCoord.xy);
  col=col*vec3(1.04,1.02,1.02)-vec3(.023,.018,.006);
  return clamp(col+(grain-.5)*.019,0.,1.);
}`
export const skyVertex=`
varying vec3 dir;
void main(){
  dir=position;
  gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
}`
export const sky=shared+`
varying vec3 dir;
void main(){
  vec3 d=normalize(dir);
  float h=max(.0,d.y),hue=max(.0,dot(d,sun));
  float west=pow(hue,3.);
  vec3 high=vec3(.095,.205,.385);
  vec3 low=mix(vec3(.66,.765,.895),vec3(1.,.72,.54),.9*west);
  vec3 col=mix(low,high,1.-exp(-h*2.95));
  col+=vec3(.17,.03,.014)*exp(-abs(h-.122)*10.);
  vec2 p=d.xz/(h+.09)*vec2(1.6,3.4);
  p.x+=clock*.004;
  float a=cloud(p+cloud(p*.33)*1.2);
  float b=cloud(p*2.2+3.);
  float coverage=smoothstep(.46,.74,a*.8+b*.2)*smoothstep(0.,.12,h);
  vec3 base=mix(vec3(.29,.36,.51),vec3(.78,.57,.54),west);
  vec3 rim=mix(vec3(.88,.76,.76),vec3(1.,.67,.49),west);
  col=mix(col,mix(rim,base,smoothstep(.43,.68,a)),coverage*.73);
  col+=vec3(.107,.093,.081)*pow(hue,24.)+vec3(.32,.25,.14)*pow(hue,680.);
  col=mix(col,vec3(1.,.941,.771),smoothstep(.99993,.99996,hue));
  gl_FragColor=vec4(finish(col),1.);
}`
export const city=shared+`
uniform sampler2D bricks,atlas,shadeMap,leaves;
uniform mat4 lightVP;
uniform bool reflected;
varying vec3 P,N,C;
varying vec2 U;
varying float K;
float shade(vec3 pos){
  vec3 q=(lightVP*vec4(pos,1.)).xyz*.5+.5;
  if(max(abs(q.x-.5),abs(q.y-.5))>.499)return 1.;
  vec2 s=vec2(.00016,.00006);
  float z=q.z-.00038;
  return .25*(step(z,texture2D(shadeMap,q.xy+s).r)+step(z,texture2D(shadeMap,q.xy-s).r)
    +step(z,texture2D(shadeMap,q.xy+vec2(-s.y,s.x)).r)+step(z,texture2D(shadeMap,q.xy+vec2(s.y,-s.x)).r));
}
void main(){
  if(reflected && P.y<0.)discard;
  vec3 V=normalize(cameraPosition-P);
  float dist=length(cameraPosition-P);
  vec3 m=normalize(N);
  float up=max(m.y,0.);
  vec2 wall=vec2(abs(m.x)>.55?P.z:P.x,P.y);
  vec2 uv=abs(m.y)>.55?P.xz:wall;
  float seed=n(uv*2.);
  float dirt=n(uv*.54);
  float grain=texture2D(noiseMap,uv*.22).z;
  vec3 lightDir=normalize(vec3(-.84,.49,-.38));
  float lambert=max(dot(m,lightDir),0.);
  float direct=mix(shade(P+m*.092),1.,smoothstep(230.,370.,dist));
  float exposure=.7+.3*smoothstep(-1.,15.,P.y);
  float fres=pow(1.-clamp(dot(m,V),0.,1.),4.);
  vec3 ambient=vec3(.59,.655,.78)*(.87+.32*m.y)*exposure;
  vec3 lighting=ambient+vec3(.83,.54,.335)*direct*lambert;
  vec3 c=C;
  int k=int(K+.5);
  if(k==1){
    vec3 brick=texture2D(bricks,uv/vec2(4.48,3.49)).rgb;
    float streak=n(uv*vec2(5.,.25));
    c*=.75+.26*smoothstep(.22,.7,streak)+.1*n(uv*.16);
    c*=.92+.12*dirt+.08*grain+.1*seed+.14*streak;
    c=mix(c*brick,vec3(.64,.53,.45),smoothstep(.87,.975,brick.r)*.49);
    c*=.83+.17*smoothstep(.0,.9,P.y);
    lighting+=vec3(.16,.071,.025);
  }else if(k==2){
    vec2 edge=abs(fract(uv/vec2(1.85,4.2))-.5);
    c*=.79+.28*grain+.075*seed-.19*step(.493,max(edge.x,edge.y));
    c+=vec3(.17,.23,.32)*smoothstep(.42,.63,dirt*.35+n(uv*.25)*.65)*(.16+fres);
    c+=vec3(.36,.23,.12)*direct*pow(max(dot(reflect(-V,m),sun),0.),30.);
  }else if(k==7){
    c*=.63+.44*n(uv*vec2(39.,3.))+.23*grain+.1*dirt;
    c*=.73+.27*step(.08,fract(uv.x*5.));
  }else if(k==8)c*=.75+.3*grain+.15*seed+.1*dirt;
  else if(k==9){
    float leaf=texture2D(leaves,U).r;
    if(leaf<.32)discard;
    lighting=vec3(.73,.81,.88)+direct*vec3(.55,.29,.14)*abs(dot(m,lightDir));
    c*=(.55+.49*leaf+.18*grain)*(.71+.38*smoothstep(3.,7.,P.y));
  }
  else if(k==10){
    c*=.89+.17*grain+.12*seed;
    c+=vec3(.38,.47,.55)*fres*.54;
  }
  vec3 col=c*lighting;
  #ifdef USE_INSTANCING
    col+=c*vec3(.255,.236,.205)+.053*fres;
  #endif
  if(k==3||k==6||k==11){
    vec3 pane=texture2D(atlas,U).rgb;
    vec3 R=reflect(-V,m);
    float room=step(pane.b*1.18,pane.r);
    float shine=.22+.28*smoothstep(-.36,.17,R.y)+.4*fres;
    vec3 refl=mix(vec3(.065,.11,.18),vec3(.54,.69,.89),smoothstep(.03,.75,R.y+.15*dirt));
    refl+=vec3(.63,.29,.13)*pow(max(.0,dot(R,sun)),18.);
    if(k==11)col=pane*vec3(1.06,1.,.96);
    else {
      col=mix(pane*vec3(.81,.86,.95),refl,shine*.69);
      col=mix(col,pane*vec3(1.16,1.,.85)+refl*fres*.24,room);
      if(k==6)col+=vec3(.063,.03,.008);
    }
  }else if(k==4)col=c*1.24;
  else if(k==5){
    vec2 cell=wall/vec2(1.6,2.24);
    vec2 pt=fract(cell);
    float window=step(.26,pt.x)*step(.32,pt.y);
    float rnd=hash(floor(cell)+floor(P.xz*.01));
    float floorLight=hash(vec2(floor(cell.y),floor(P.x*.03+P.z*.03)));
    float lit=smoothstep(.78,.87,rnd*.7+floorLight*.45);
    col=c*(.6+.38*lambert+.32*up)+vec3(.045,.078,.1)*window;
    float winFade=smoothstep(.0,.006,abs(dFdx(cell.x))+abs(dFdy(cell.y)));
    col+=vec3(.97,.72,.47)*window*lit*(1.-abs(m.y))*(.43+.57*winFade);
    col+=vec3(.2,.11,.045)*pow(max(0.,dot(reflect(-V,m),sun)),4.);
  }
  if(k!=4 && k!=6 && k!=11 && P.y<5. && dist<86.){
    vec2 g=vec2(abs(mod(P.x+33.5,67.)-33.5),P.z);
    float pool=exp(-.16*abs(g.x-6.4)-.17*abs(mod(P.z+10.,18.)-9.));
    col+=vec3(.29,.12,.03)*pool*(1.-P.y*.16);
  }
  gl_FragColor=vec4(finish(air(col,dist,-V)),1.);
}`
export const wet=shared+`
uniform sampler2D mirrorMap,groundMap;
uniform vec2 size;
varying vec3 P;
varying float K;
varying vec3 C;
void main(){
  vec2 uv=gl_FragCoord.xy/size;uv.y=1.-uv.y;
  float d=distance(P,cameraPosition);
  vec3 V=normalize(cameraPosition-P);
  float angle=1.-max(0.,V.y);
  float grain=texture2D(noiseMap,P.xz*.33).y;
  vec3 col;
  if(K>1.5){
    vec2 pos=P.xz*vec2(.8,5.);
    float chop=n(pos+vec2(clock*.5,clock*.8))-.5;
    chop+=.55*(n(P.xz*vec2(.29,1.17)-clock*.52)-.5);
    float fine=n(pos*vec2(2.,3.)+vec2(-clock*.8,clock*1.16))-.5;
    float slope=chop+fine*.61+.065*sin(P.x*2.1+P.z*3.3+clock*2.);
    vec2 q=uv+vec2(.016*chop,.16*slope);
    q.y=clamp(q.y,.005,.995);
    vec3 sky=texture2D(mirrorMap,q).rgb;
    col=mix(vec3(.061,.17,.26),sky,.32+.29*pow(angle,3.));
    col+=vec3(.006,.018,.025)+slope*.16;
    col+=vec3(.6,.37,.19)*pow(max(0.,dot(-V,sun)),60.)*smoothstep(.09,.4,slope);
    col=air(col,d*.42,-V);
  }else{
    bool road=K<.5;
    vec2 grid=road?P.xz*vec2(3.1,5.4):P.xz*.72;
    grid.x+=.5*mod(floor(grid.y),2.);
    vec2 fp=fract(grid)-.5;
    float cell=hash(floor(grid));
    float far=1.-smoothstep(12.,48.,d);
    float edge=length(max(abs(fp)-.38,vec2(0.)));
    float line=smoothstep(.057,.116,edge)*far;
    float poolMask=smoothstep(.425,.67,n(P.xz*.91)*.22+n(P.xz*.34)*.66+.115*grain);
    float damp=road?.38+.53*poolMask:.16+.33*poolMask;
    vec2 ripple=(texture2D(noiseMap,P.xz*.072).rg-.5)*.016;
    ripple+=((cell-.5)*.029+line*.03)*far*vec2(.3,1.);
    ripple*=1.3-poolMask*.78;
    vec2 q=uv+ripple;
    vec3 ref=texture2D(mirrorMap,q).rgb*.42;
    float spread=.007+(1.-poolMask)*.027;
    for(int i=1;i<=3;i++){
      vec2 stepUV=vec2(0.,float(i)*spread);
      ref+=(texture2D(mirrorMap,q+stepUV).rgb+texture2D(mirrorMap,q-stepUV).rgb)*.097;
    }
    float detail=.78+.22*grain+.23*(cell-.5)*far-.27*line+.19*n(P.xz*1.9);
    col=C*detail*vec3(.68,.76,.87);
    col=mix(col,ref,damp*(.45+.4*angle));
    col+=max(vec3(0.),ref-vec3(.52,.445,.31))*vec3(.52,.35,.18)*damp;
    col*=1.-line*.23;
    vec3 ao=texture2D(groundMap,(P.xz+vec2(736.,712.))/1024.).rgb;
    col*=.22+.78*ao.x;
    col+=vec3(.21,.094,.029)*(ao.x-ao.y)*detail;
    col+=vec3(.032,.026,.021)*(1.-ao.x);
    col=air(col,d,-V);
  }
  gl_FragColor=vec4(finish(col),1.);
}`
