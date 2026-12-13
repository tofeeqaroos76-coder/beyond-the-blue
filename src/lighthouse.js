// Cape lantern. Coordinates are in the island's survey frame with the
// origin at the centre of the light, vertical elevations relative to sea.
import * as T from './three.module.js'
import {terrainHeight} from './route.js'

const X=198.5, Z=91.4, TAU=2*Math.PI, H=(x,z)=>terrainHeight(X+x,Z+z)
const {sin,cos,abs,exp,hypot,max,min,floor,pow}=Math
const v=(x,y,z)=>new T.Vector3(x,y,z)
const smooth=(a,b,x)=>T.MathUtils.smoothstep(x,a,b)
const yAxis=v(0,1,0)
const boxGeo=new T.BoxGeometry()
const ballGeo=new T.SphereGeometry(1,12,7)
const cylGeo=new T.CylinderGeometry(1,1,1,7)
const identity=new T.Quaternion()
const tint=new T.Color(), p=v(0,0,0), n=v(0,0,0), rot=new T.Quaternion()
const mat=new T.Matrix4(), nm=new T.Matrix3()

// Sample the actual stair treads and boulders once at build time. This keeps
// free flight above the detailed coast without raycasting every frame.
const step=.25, nx=289,nz=217, x0=36,z0=27
const ground=new Float32Array(nx*nz).fill(-32)
function survey(batch,start=0){
  const {p,i}=batch
  for(let k=start;k<i.length;k+=3){
    const a=i[k]*3,b=i[k+1]*3,c=i[k+2]*3
    if(max(p[a+1],p[b+1],p[c+1])<-.3)continue
    const ax=p[a],az=p[a+2],ay=p[a+1]
    const ux=p[b]-ax,uz=p[b+2]-az,uy=p[b+1]-ay
    const vx=p[c]-ax,vz=p[c+2]-az,vy=p[c+1]-ay
    const det=ux*vz-uz*vx
    if(abs(det)<.000001)continue
    const ix0=max(0,Math.ceil((min(ax,p[b],p[c])+x0)/step))
    const iz0=max(0,Math.ceil((min(az,p[b+2],p[c+2])+z0)/step))
    const ix1=min(nx-1,floor((max(ax,p[b],p[c])+x0)/step))
    const iz1=min(nz-1,floor((max(az,p[b+2],p[c+2])+z0)/step))
    for(let iz=iz0;iz<=iz1;iz++)for(let ix=ix0;ix<=ix1;ix++){
      const dx=ix*step-x0-ax,dz=iz*step-z0-az
      const u=(dx*vz-dz*vx)/det,v=(dz*ux-dx*uz)/det
      if(u<-.0001||v<-.0001||u+v>1.0001)continue
      const id=ix+nx*iz
      ground[id]=max(ground[id],ay+u*uy+v*vy)
    }
  }
}
export function beaconFloor(x,z){
  const ix=floor((x-X+x0)/step), iz=floor((z-Z+z0)/step)
  if(ix<0||ix>=nx-1||iz<0||iz>=nz-1)return -32
  const k=ix+nx*iz
  return max(ground[k],ground[k+1],ground[k+nx],ground[k+nx+1])
}

// Static parts are combined by finish and viewing distance. A rail or a
// window mullion doesn't cost another call to the renderer.
class Batch{
  constructor(){
    this.p=[]; this.n=[]; this.c=[]; this.i=[]
  }
  add(g,color,x,y,z,sx=1,sy=1,sz=1,q=identity){
    const {position,normal}=g.attributes,offset=this.p.length/3
    mat.compose(v(x,y,z),q,v(sx,sy,sz))
    nm.getNormalMatrix(mat)
    const c=tint.set(color)
    for(let j=0;j<position.count;j++){
      p.fromBufferAttribute(position,j).applyMatrix4(mat)
      n.fromBufferAttribute(normal,j).applyNormalMatrix(nm)
      this.p.push(p.x,p.y,p.z)
      this.n.push(n.x,n.y,n.z)
      this.c.push(c.r,c.g,c.b)
    }
    const ids=g.index?.array, count=ids?ids.length:position.count
    for(let i=0;i<count;i++)this.i.push(offset+(ids?ids[i]:i))
  }
  box(col,x,y,z,a,b,c,ry=0,rz=0,rx=0){
    rot.setFromEuler(new T.Euler(rx,ry,rz,'YXZ'))
    this.add(boxGeo,col,x,y,z,a,b,c,rot)
  }
  ball(col,x,y,z,a,b=a,c=a){ this.add(ballGeo,col,x,y,z,a,b,c) }
  cyl(col,y0,y1,r0,r1=r0,sides=36,x=0,z=0){
    const geo=new T.CylinderGeometry(r1,r0,y1-y0,sides)
    this.add(geo,col,x,(y0+y1)*.5,z)
  }
  ring(col,r,y,thickness,sides=48){
    const geo=new T.TorusGeometry(r,thickness,6,sides)
    this.add(geo,col,0,y,0,1,1,1,rot.setFromAxisAngle(v(1,0,0),Math.PI/2))
  }
  bar(col,a,b,r){
    const axis=b.clone().sub(a), centre=a.clone().lerp(b,.5)
    const len=axis.length()
    if(len<.0001)return
    rot.setFromUnitVectors(yAxis,axis.normalize())
    this.add(cylGeo,col,centre.x,centre.y,centre.z,r,len,r,rot)
  }
  quad(a,b,c,d,color,variant){
    const offset=this.p.length/3
    const nn=b.clone().sub(a).cross(c.clone().sub(a)).normalize()
    tint.set(color)
    for(const pt of [a,b,c,d]){
      this.p.push(pt.x,pt.y,pt.z);this.n.push(nn.x,nn.y,nn.z)
      this.c.push(tint.r,tint.g,tint.b)
    }
    this.i.push(offset,offset+1,offset+2,offset,offset+2,offset+3)
    if(variant!==undefined){
      this.uv??=[]
      const start=variant%4*.25+.001, end=start+.248
      this.uv.push(start,0,end,0,end,1,start,1)
    }
  }
  mesh(parent,material,reflect=false,cast=true){
    const g=new T.BufferGeometry()
    for(const [k,b] of [['position',this.p],['normal',this.n],['color',this.c]])
      g.setAttribute(k,new T.Float32BufferAttribute(b,3))
    if(this.uv)g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setIndex(this.i)
    g.computeBoundingSphere()
    const mesh=new T.Mesh(g,material)
    mesh.castShadow=cast; mesh.receiveShadow=true
    mesh.userData.reflect=reflect
    parent.add(mesh)
    this.p=this.n=this.c=this.i=this.uv=null
    return mesh
  }
}

const grainGLSL=`
  varying vec3 capeP;
  float hc(vec2 p){
    vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
    a+=dot(a,a.yzx+31.32);
    return fract((a.x+a.y)*a.z);
  }
  float nc(vec2 p){
    vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hc(i),hc(i+vec2(1.,0.)),f.x),mix(hc(i+vec2(0.,1.)),hc(i+1.),f.x),f.y);
  }
`
function weathered(key,roughness,fragment){
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness,side:T.DoubleSide})
  m.customProgramCacheKey=()=>'cape-'+key
  m.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 capeP;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncapeP=position;')
    shader.fragmentShader=grainGLSL+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n'+fragment)
  }
  return m
}
function limewash(){
  return weathered('lime',.79,`
    vec2 uv=capeP.xz+vec2(.85,-.73)*capeP.y;
    float grain=nc(uv*39.);
    float broad=nc(uv*1.84);
    float patina=.65*nc(uv*4.57)+.35*nc(uv*13.8);
    float detail=1.-smoothstep(.012,.09,max(length(dFdx(uv)),length(dFdy(uv))));
    diffuseColor.rgb*=vec3(.935+.12*broad+.076*(grain-.5)*detail+.081*(patina-.43)*(.28+.72*detail));
    float r=length(capeP.xz);
    if(capeP.y>10.6 && r<2.35){
      float yr=capeP.y-10.6;
      float flow=nc(vec2(atan(capeP.x,capeP.z)*23.,yr*.68));
      float marks=(.44+.36*flow+.20*grain)*exp(-min(yr,abs(yr-9.03))*1.83);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.41,.50,.49),marks);
      float band=exp(-abs(19.76-capeP.y)*3.2);
      diffuseColor.rgb*=1.-.35*band;
      float h=capeP.y*3.8;
      float seam=min(abs(fract(h)-.5),abs(fract(atan(capeP.x,capeP.z)*18./6.283+.5*floor(h+.5))-.5));
      diffuseColor.rgb*=1.-.09*(1.-smoothstep(.0,.035,seam))*detail;
    }
  `)
}
function granite(){
  return weathered('gneiss',.89,`
    vec2 uv=capeP.xz+vec2(.61,-.52)*capeP.y;
    float noise1=nc(uv*2.14), noise2=nc(uv*8.2);
    float body=nc(uv*.72)*.51+.30*noise1+.19*noise2;
    float weather=nc(uv*34.)*.65+.35*nc(uv*73.);
    float detail=1.-smoothstep(.03,.26,max(length(dFdx(uv)),length(dFdy(uv))));
    float mark=capeP.y+.29*capeP.x-.19*capeP.z+.18*body+.042*noise2;
    float current=nc(vec2(uv.x*.89,mark*6.4));
    float seam=smoothstep(.0,.037,abs(current-.37));
    float grain=nc(vec2(uv.x*7.2,mark*34.));
    vec3 rock=mix(vec3(.41,.49,.57),vec3(1.14,1.02,.92),smoothstep(.2,.8,body));
    rock*=.64+.56*current+.36*(grain-.5)*detail+.48*(weather-.5)*detail;
    rock+=vec3(.25,.234,.201)*(1.-seam)*smoothstep(.28,.71,noise1)*detail;
    rock*=mix(vec3(.33,.47,.52),vec3(1.),smoothstep(.18,.75,capeP.y-.21*noise1));
    float lichen=smoothstep(.6,.84,.44*noise1+.32*weather+.24*noise2)*smoothstep(.95,1.9,capeP.y);
    rock=mix(rock,vec3(.76,.81,.39),lichen);
    diffuseColor.rgb*=rock;
  `)
}

const pearl=0xede6ce, ivory=0xfff9e6, ink=0x152f39, enamel=0x22434b, copper=0x417872
const deep=0x0c2635, gold=0xdcad63, trim=0xb6aa92, cedar=0x9e5739
const polar=(a,r,y,s=0)=>v(s*cos(a)+r*sin(a),y,r*cos(a)-s*sin(a))
function tower(body,metal,details,bevel,panes,lens,windows){
  const r=y=>2.06-(y-10.74)*.065
  // Separate plinth stones, dressed limestone coping and mildly tapered shaft.
  body.cyl(0x615c55,7.76,10.42,2.81,2.56,48)
  const blocks=[0xaea28e,0x8a847d,0xb7ae9c,0xaea595,0x978c82]
  for(let j=0;j<5;j++){
    const y=10.188-j*.36,base=2.615+j*.06
    for(let i=0;i<20;i++){
      const a=(i+.5*(j%2))*TAU/20
      const pos=polar(a,base,y)
      body.box(blocks[(i*7+j*3+floor(i*j*.47))%5],pos.x,y,pos.z,.310*base,.344,.183,a)
    }
  }
  body.cyl(pearl,10.34,10.56,2.83,2.79,48)
  body.cyl(0xc2b59c,10.56,10.92,2.24,2.15,48)
  body.cyl(0xeee9db,10.76,19.79,r(10.76),r(19.79),64)
  body.ring(0xdecfad,2.13,10.95,.062)
  body.ring(pearl,1.52,19.27,.062)
  for(let i=0;i<14;i++){
    const a=i*TAU/14,pt=polar(a,1.73,19.56)
    body.box(pearl,pt.x,pt.y,pt.z,.158,.24,.69,a,0,-.53)
  }
  body.cyl(0xb7b6ab,19.52,19.88,1.46,2.08,56)
  body.cyl(0xf0eddf,19.86,20.18,2.19,2.19,56)
  body.cyl(pearl,20.16,20.27,2.27,2.27,56)
  metal.cyl(enamel,20.27,20.38,2.27,2.23,56)
  metal.ring(ink,2.20,20.33,.058,56)
  metal.cyl(ink,20.38,21.02,1.44,1.39,32)
  metal.cyl(copper,21.02,21.16,1.47,1.47,48)
  metal.ring(gold,1.47,21.14,.025)
  for(let i=0;i<24;i++){
    const a=i*TAU/24,b=(i+1)*TAU/24
    metal.bar(ink,polar(a,2.15,20.36),polar(a,2.15,21.48),.038)
    details.ball(ink,...polar(a,2.15,21.51).toArray(),.055)
    if(i%3===1){
      bevel.bar(enamel,polar(a,2.15,20.43),polar(b,2.15,21.47),.016)
      bevel.bar(enamel,polar(a,2.15,21.47),polar(b,2.15,20.43),.016)
    }
  }
  for(const y of [20.56,21.02,21.48])metal.ring(ink,2.15,y,y>21.2?.046:.027,72)
  // A faceted glazed lantern room with crossing muntins, blue copper ribs.
  const bays=12
  for(let i=0;i<bays;i++){
    const a=i*TAU/bays,b=(i+1)*TAU/bays
    metal.bar(ink,polar(a,1.36,21.1),polar(a,1.36,23.12),.055)
    panes.quad(polar(a,1.35,21.17),polar(b,1.35,21.17),polar(b,1.35,23.11),polar(a,1.35,23.11),0x69bad2)
    bevel.bar(enamel,polar(a,1.35,21.18),polar(b,1.35,22.05),.017)
    bevel.bar(enamel,polar(a,1.35,22.05),polar(b,1.35,23.07),.017)
    for(const y of [21.22,22.06,23.03])bevel.bar(ink,polar(a,1.36,y),polar(b,1.36,y),.022)
  }
  metal.cyl(enamel,23.05,23.32,1.49,1.51,48)
  metal.cyl(ink,23.30,23.39,1.63,1.63,48)
  const dome=[[1.62,23.39],[1.37,23.52],[1.25,23.85],[1.04,24.12],[.73,24.37],[.33,24.56],[.14,24.76]]
  for(let j=1;j<dome.length;j++){
    const [r0,y0]=dome[j-1],[r1,y1]=dome[j]
    metal.cyl(j===1?0x274e52:copper,y0,y1,r0,r1,48)
    for(let i=0;i<16;i++){
      const a=TAU*i/16
      metal.bar(0x244e50,polar(a,r0,y0),polar(a,r1,y1),.021)
    }
  }
  metal.cyl(ink,24.76,25.15,.17,.14)
  metal.ball(gold,0,25.26,0,.19)
  metal.cyl(ink,25.36,27.18,.042,.022,9)
  metal.ball(gold,0,27.18,0,.062)
  metal.bar(gold,v(-.65,25.96,0),v(.69,25.96,0),.028)
  metal.quad(v(.68,25.72,0),v(.23,25.89,0),v(.23,26.04,0),v(.68,26.22,0),gold)
  metal.quad(v(-.87,25.96,0),v(-.45,25.77,0),v(-.55,25.96,0),v(-.45,26.15,0),gold)
  // Dioptric lens and its stacked prismatic annuli.
  metal.cyl(ink,21.02,21.34,.44,.41,24)
  lens.cyl(0xffd288,21.35,22.89,.32,.32,32)
  for(let i=0;i<17;i++){
    const y=21.38+.09*i,R=.394+.12*sin(Math.PI*i/16)
    lens.cyl(0xffe6a9,y,y+.058,R,R-.039,32)
    metal.ring(0x96734f,R-.07,y+.061,.012,28)
  }
  for(const y of [21.33,22.91])metal.cyl(gold,y-.04,y+.04,.49,.49,28)
  // Raised architraves and deep inset timber joinery. The local Z axis
  // always points outward, so the surround tapers along with the wall.
  function recess(y,a,w,h,entry=false){
    const b=(pool,col,u,bottom,front,width,height,depth)=>{
      const mid=y+bottom+height/2
      const pt=polar(a,r(mid)+front,mid,u)
      pool.box(col,pt.x,pt.y,pt.z,width,height,depth,a,0,-.065)
    }
    const lip=entry?.097:.002
    b(body,0x8b8673,0,-.06,lip*.4,w+.28,h+.18,.21)
    b(body,deep,0,0,lip+.061,w,h,.032)
    for(const sign of [-1,1]){
      b(body,pearl,sign*(w/2+.069),-.025,lip+.11,.152,h+.142,.219)
      b(details,0xa59374,sign*(w/2-.054),0,lip+.105,.062,h,.074)
    }
    b(body,pearl,0,h+.05,lip+.111,w+.43,.15,.271)
    b(body,pearl,0,-.142,lip+.116,w+.41,.122,.264)
    if(entry){
      b(body,0x255463,0,0,lip+.085,w-.14,h-.05,.037)
      for(const t of [-.284,.284]){
        for(const yy of [.13,.83])b(details,0x143846,t,yy,lip+.11,.434,.577,.033)
        for(const yy of [.17,.87])b(details,0x284b51,t,yy,lip+.13,.377,.503,.031)
      }
      b(details,0x162830,0,1.58,lip+.12,w-.26,.632,.036)
      for(const xx of [-.31,0,.31])b(windows,0x6fa2ae,xx,1.65,lip+.15,.252,.48,.04)
      b(details,gold,.395,.88,lip+.177,.061,.312,.066)
      for(let i=0;i<13;i++){
        const rad=(i+.5)*Math.PI/13,q=polar(a,r(y+h+.18)+.172,y+h+.138+.705*sin(rad),.71*cos(rad))
        details.box(i===6?ivory:pearl,q.x,q.y,q.z,.184,i===6?.305:.219,.272,a,rad-Math.PI/2)
      }
      const centre=polar(a,r(y+h+.308)+.14,y+h+.142)
      details.add(new T.CircleGeometry(.612,24,0,Math.PI),enamel,centre.x,centre.y,centre.z,1,1,1,rot.setFromAxisAngle(yAxis,a))
      for(let i=0;i<7;i++){
        const angle=i*Math.PI/6
        bevel.bar(gold,polar(a,r(y+h+.308)+.163,y+h+.142),polar(a,r(y+h+.308)+.163,y+h+.142+.586*sin(angle),.586*cos(angle)),.016)
      }
    } else {
      for(const x of [-.125,.125])for(const f of [0,.5]){
        b(windows,0x396773,x,h*f+.062,lip+.111,.218,h*.5-.092,.039)
      }
      b(details,ivory,0,.03,lip+.137,.034,h-.06,.041)
      b(details,ivory,0,h*.5-.012,lip+.14,w-.094,.032,.043)
    }
  }
  const door=-Math.PI/2-.15
  recess(10.64,door,1.29,2.25,true)
  for(let phase=0;phase<4;phase++){
    const angle=door+phase*Math.PI/2
    for(const h of [11.55,14.65,17.42]){
      if(h<12 && phase===0)continue
      recess(h,angle,.622,1.18)
    }
  }
  const stairStart=body.i.length
  for(let i=0;i<7;i++){
    const pt=polar(door-.18,2.73+.301*i,10.484-.169*i)
    body.box(i%2?trim:pearl,pt.x,pt.y-.176,pt.z,1.83,.405,.419,door-.18)
  }
  survey(body,stairStart)
}

// Keeper's cottage, clay pantiles and painted timber joinery.
function cottage(body,details,metal,windows){
  const houseStart=body.i.length, tileStart=details.i.length
  const x=-4.19, z=-7.27, floorY=8.72, top=floorY+2.72, peak=top+1.29
  body.box(0x8f897c,x,6.82,z,6.28,3.66,4.18)
  body.box(pearl,x,8.64,z,6.38,.19,4.28)
  body.box(ivory,x,floorY+1.36,z,5.92,2.72,3.78)
  for(let row=0;row<10;row++){
    const y=8.397-row*.354
    const tones=[0xa69683,0xa69584,0x8d8b87,0xb2a290,0x99938c]
    for(const sign of [-1,1]){
      for(let b=0;b<8;b++){
        const stagger=.42*(row%2), edge=b===7?stagger:0
        const offset=(b+.5+stagger-edge*.5)*6.26/8-3.13
        if(H(x+offset,z+sign*2.1)>y+.25)continue
        details.box(tones[(b*3+row)%5],x+offset,y,z+sign*2.09,.767*(1-edge),.329,.118)
      }
      for(let b=0;b<5;b++){
        const stagger=.31*(row%2), edge=b===4?stagger:0
        const offset=(b+.5+stagger-edge*.5)*4.12/5-2.06
        if(H(x+sign*3.15,z+offset)>y+.25)continue
        details.box(tones[(row*3+b)%5],x+sign*3.15,y,z+offset,.112,.329,.803*(1-edge))
      }
    }
  }
  for(const sign of [-1,1]){
    const dx=x+2.96*sign
    body.quad(v(dx,top,z-1.89),v(dx,top,z+1.89),v(dx,peak,z+.003),v(dx,peak,z-.003),pearl)
    body.box(enamel,dx,top-.144,z,.19,.13,3.9)
    const zz=z+sign*1.91
    body.box(0x1e4244,x,top-.129,zz,6.31,.157,.216)
    body.box(0xa5442a,x,top+.51,z+sign*1.15,6.69,.16,2.79,0,0,sign*.59)
    for(let j=0;j<11;j++){
      const h=peak+.083-j*.145, offset=sign*j*.218
      details.box([0xc65c3c,0xc76948,0xbe5a3d,0xa94431][j%4],x,h,z+offset,6.69,.098,.28,0,0,sign*.54)
    }
    for(let j=0;j<35;j++){
      const dx=x-3.28+j*.193
      details.bar([0xdd8060,0xb0573a,0xcb6645,0xd7805d][j%4],v(dx,peak+.153,z),v(dx,top-.108,z+sign*2.307),.055)
    }
    details.bar(enamel,v(x-3.38,top-.27,z+sign*2.317),v(x+3.38,top-.27,z+sign*2.317),.068)
    for(const d of [-1,1]){
      const dx=x+2.96*d
      details.bar(enamel,v(dx,top-.22,z+sign*2.32),v(dx,top-.51,z+sign*2.01),.049)
      details.bar(enamel,v(dx,top-.49,z+sign*2.01),v(dx,floorY,z+sign*2.01),.049)
      details.bar(pearl,v(x+d*3.347,peak+.044,z),v(x+d*3.347,top-.235,z+sign*2.32),.098)
    }
  }
  details.bar(cedar,v(x-3.41,peak+.167,z),v(x+3.41,peak+.167,z),.132)
  body.box(pearl,x+1.88,peak-.18,z-.73,.62,1.97,.49)
  body.box(0x95513b,x+1.88,peak+.82,z-.73,.84,.186,.63)
  for(const d of [-.133,.133])details.cyl(cedar,peak+.91,peak+1.25,.126,.106,14,x+1.88+d,z-.73)
  survey(body,houseStart)
  survey(details,tileStart)
  function window(cx,cz,a,door=false){
    const h=door?2.03:1.24,y=floorY+(door?1.018:1.53)
    const part=(pool,c,u,dy,th,w,hh,d)=>{
      pool.box(c,cx+u*cos(a)+th*sin(a),y+dy,cz-u*sin(a)+th*cos(a),w,hh,d,a)
    }
    part(body,0xb19778,0,.0,.026,1.21,h+.25,.12)
    part(body,deep,0,.0,.109,1.037,h,.08)
    part(windows,door?0x2b6671:0x779aaa,0,0,.158,.93,h-.09,.026)
    for(let i=-1;i<=1;i++)part(details,ivory,.454*i,0,.188,.054,h,.039)
    for(let i=-1;i<=2;i++)part(details,ivory,0,(i-.5)*h/3,.188,.988,.049,.043)
    part(body,trim,0,h/2+.16,.087,1.326,.125,.388)
    if(!door){
      part(body,trim,0,-h/2-.146,.08,1.335,.134,.324)
      for(const sign of [-1,1]){
        part(body,0x245662,.786*sign,0,.126,.466,h+.075,.12)
        for(let i=-4;i<=4;i++)part(details,0x488386,.786*sign,.123*i,.203,.362,.066,.063)
      }
    } else {
      part(details,enamel,0,-.527,.209,.899,.925,.067)
      part(details,gold,-.33,-.072,.258,.053,.228,.105)
    }
  }
  window(x-2.98,z-.39,-Math.PI/2,true)
  window(x+2.98,z,Math.PI/2)
  for(const side of [-1,1])for(const d of [-1,1])window(x+d*1.38,z+side*1.894,side===1?0:Math.PI)
  body.box(pearl,x-3.26,floorY-.236,z-.39,.604,.432,1.74)
  metal.bar(ink,v(x-2.98,top+.45,z),v(x-3.26,top+.45,z),.028)
  metal.cyl(enamel,top+.311,top+.45,.144,.056,12,x-3.278,z)
  windows.ball(0xfbe3ad,x-3.278,top+.242,z,.104,.126,.104)
  metal.cyl(enamel,top+.081,top+.132,.085,.117,12,x-3.278,z)
  for(const sign of [-1,1])for(const u of [-1.38,1.38]){
    const xx=x+u, zz=z+2.14*sign
    body.box(cedar,xx,9.271,zz,1.26,.25,.293)
    details.box(0xcb7352,xx,9.408,zz,1.307,.069,.349)
    for(const d of [-.42,.42])details.box(enamel,xx+d,9.131,zz,.06,.06,.346)
  }
  for(const [xx,zz] of [[-9.94,-8.18],[-7.98,-4.84]]){
    body.cyl(0xae6044,8.48,8.914,.196,.281,18,xx,zz)
    details.cyl(0xcf7655,8.902,9.021,.309,.309,18,xx,zz)
    details.cyl(0x533c29,9.019,9.027,.272,.272,18,xx,zz)
  }
}

function paths(body,details,metal,bevel){
  // Starting at the landing, the path climbs to the fork below the tower.
  function trail(pts,wide,rails){
    const curve=new T.CatmullRomCurve3(pts.map(([x,z,h])=>v(x,h??(H(x,z)+.17),z)))
    const n=Math.max(1,Math.ceil(curve.getLength()/.306))
    let previous=null
    for(let i=0;i<=n;i++){
      const pp=curve.getPointAt(i/n), tangent=curve.getTangentAt(i/n)
      const a=Math.atan2(tangent.x,tangent.z)
      const low=H(pp.x+.57*cos(a),pp.z-.57*sin(a))
      const high=H(pp.x-.57*cos(a),pp.z+.57*sin(a))
      const yy=max(pp.y,H(pp.x,pp.z)+.138,max(low,high)+.094)
      const base=min(low,high)-.437
      body.box(0x9d917d,pp.x,(base+yy)/2-.1,pp.z,wide-.094,yy-base-.133,.414,a)
      const tread=body.i.length
      body.box([0xc4b79f,0xd6c6ad,0xb6aa94,0xcfbda6][i%4],pp.x,yy-.088,pp.z,wide,.176,.346,a)
      survey(body,tread)
      if((i%5===0||i===n) && rails){
        const side=rails*wide*.51
        const pt=v(pp.x+side*cos(a),yy,pp.z-side*sin(a))
        const base=H(pt.x,pt.z)
        const hi=yy+.882
        body.box(pearl,pt.x,(base+hi)/2-.089,pt.z,.114,hi-base+.178,.114,a)
        details.box(0xfbf3d5,pt.x,hi,pt.z,.154,.065,.154,a)
        if(previous)for(const h of [.108,.494])details.bar(ivory,v(pt.x,hi-h,pt.z),v(previous.x,previous.y-h,previous.z),.044)
        pt.y=hi
        previous=pt
      }
    }
  }
  trail([[-23.84,-4.52,1.28],[-17.4,-4,4.76],[-15.2,-3.61,5.78],[-12.15,-3.42,7.28],[-9.61,-3.37,8.61],[-6.1,-2.73,9.37],[-4.42,-1.61,9.72]],1.43,-1)
  // Keeper's veranda. Built on timber piles so the natural incline reads
  // through the cross-braces below the platform.
  const deck=8.48, deckStart=body.i.length
  for(let i=0;i<25;i++){
    const z=-8.67+i*.188
    body.box([0xae7855,0x96684e,0xa26d50,0xba8b65,0xb3805c][i%5],-8.906,deck-.077,z,3.31,.147,.181)
  }
  survey(body,deckStart)
  const posts=[[-10.47,-4.18],[-10.47,-5.68],[-10.47,-7.18],[-10.47,-8.67],[-8.92,-8.67],[-7.41,-8.67]]
  let last
  for(const [x,z] of posts){
    const ground=H(x,z)
    body.box(0x765239,x,(ground+deck)*.5-.23,z,.221,deck-ground+.19,.221)
    body.box(pearl,x,deck+.46,z,.11,.947,.11)
    details.box(ivory,x,deck+.934,z,.155,.067,.155)
    if(last){
      const [x0,z0]=last, dx=x-x0,dz=z-z0,a=Math.atan2(-dz,dx),span=hypot(dx,dz)
      body.box(0x614837,(x+x0)*.5,deck-.31,(z+z0)*.5,span,.334,.22,a)
      for(const h of [.36,.885])details.box(ivory,(x+x0)*.5,deck+h,(z+z0)*.5,span,.079,.083,a)
      for(let i=1;i<6;i++)details.box(pearl,x0+i*dx/6,deck+.354,z0+i*dz/6,.052,.713,.052)
      for(const side of [0,1]){
        const low=deck-1.97, high=deck-.39
        details.bar(0x735744,v(x0,side?high:low,z0),v(x,side?low:high,z),.087)
      }
    }
    last=[x,z]
  }
  // A small spare life buoy, with lashings and faded vermilion panels.
  const hoop=new T.TorusGeometry(.288,.072,8,48)
  details.add(hoop,0xe0613c,-10.613,8.991,-5.69,1,1,1,rot.setFromAxisAngle(yAxis,Math.PI/2))
  for(let j=0;j<4;j++){
    const a=Math.PI*(j+.5)*.5
    const patch=new T.TorusGeometry(.288,.077,8,6,.36)
    const r=new T.Quaternion().setFromEuler(new T.Euler(0,Math.PI/2,a,'YXZ'))
    details.add(patch,ivory,-10.613,8.991,-5.69,1,1,1,r)
  }
  const pierStart=body.i.length
  for(let i=0;i<24;i++){
    const x=-30.19+i*.277
    body.box([0x875c44,0xa47555,0x95725a,0xb38f6e][i%4],x,1.22,-4.51,.268,.132,2.32)
  }
  survey(body,pierStart)
  for(const sign of [-1,1]){
    const z=-4.51+sign*1.014
    metal.box(0x483625,-27.04,1.059,z,6.59,.25,.21)
    for(let i=0;i<5;i++){
      const x=-30.07+i*1.51
      body.cyl(0x765540,-.69,1.82,.129,.129,12,x,z)
      details.cyl(ivory,1.69,1.88,.133,.133,12,x,z)
      if(i!==4)bevel.bar(0xccb47e,v(x,1.57,z),v(x+1.51,1.57,z),.024)
    }
  }
}
function freeGround(x,z){
  if(hypot(x,z)<2.88)return false
  if(x>-8.93&&x<-1.13&&z>-9.43&&z<-5.11)return false
  if(x<0 && x>-24.88 && abs(z-max(-4.49,-1.23+.19*x))<1.12)return false
  if(x>-10.74&&x<-7.25&&z>-8.88&&z<-3.01)return false
  return true
}

// Fractured, sloping beds of rock. Vary the cross section and its tilt on
// each bed. The shader carries the same veins across adjoining boulders.
function shore(parent,rand){
  const rock=new Batch(),shingle=new Batch(),background=new Batch()
  const shapes=[]
  for(let k=0;k<11;k++){
    const g=new T.IcosahedronGeometry(1,k<6?3:1), q=g.attributes.position
    const power=3.1+rand()*2.1
    for(let j=0;j<q.count;j++){
      const x=q.getX(j),y=q.getY(j),z=q.getZ(j)
      const r=(1+.072*sin(7*x+5*y+k)*sin(5*z-4*y)+.067*sin(9*z+7*y+3*x+k*3))/pow(pow(abs(x),power)+pow(abs(y),power)+pow(abs(z),power),1/power)
      const yy=min(y*r,.75+.15*x+.21*z)
      q.setXYZ(j,x*r+.23*y-.03*z,yy+.046*sin(9*x+k)*sin(6*z),z*r-.135*x)
    }
    g.computeVertexNormals()
    shapes.push(g)
  }
  const slate=[0x857e79,0x9c9587,0xb9afa7,0xada8a2,0x928e8b,0x88868a,0x777678]
  for(let i=0;i<79;i++){
    const a=TAU*(i+.2*rand())/79
    const c=cos(a),s=sin(a)
    let lo=0,hi=42
    for(let j=0;j<11;j++){
      const mi=(lo+hi)*.5
      if(H(c*mi,s*mi)>0)lo=mi
      else hi=mi
    }
    const slope=.85+.35*cos(4*a)+.29*cos(7*a+.49)
    const angle=.2+.36*sin(a*3.64)
    for(let j=0;j<12;j++){
      const near=j>3, big=j===0
      const off=(near?rand()*6.3-1.46:j===0?-1.75:rand()*5.9-3.51)
      const x=c*(lo+off)+rand()*1.9-.95,z=s*(lo+off)+rand()*1.9-.95
      if(x< -14&&abs(z+4.52)<(big?5.26:near?1.54:2.61))continue
      const h=H(x,z), scale=(.62+rand()*.68)*(big?2.39:near?.17+rand()*.41:1.1)*slope
      if(h<-1.85&&near)continue
      const sy=scale*(.62+rand()*.73)
      const y=max(-sy*.49,h+sy*(rand()*.29-.025))
      rot.setFromEuler(new T.Euler(.159+.175*rand(),angle+rand()*.49,-.37+.235*rand(),'YXZ'))
      const batch=near?shingle:rock
      const k=near?6+floor(rand()*5):floor(rand()*6),c1=slate[floor(rand()*7)]
      const width=scale*(.66+.83*rand()),depth=scale*(.55+.626*rand())
      batch.add(shapes[k],c1,x,y,z,width,sy,depth,rot)
      if(big&&y>.33*sy){
        const y1=(y-sy*.37-.48)*.5
        rock.add(shapes[6+k%5],0x77797c,x,y1,z,width*.94,y1+1.08,depth*.94,rot)
      }
      if(!near)background.add(shapes[6+k%5],c1,x,y,z,width,sy,depth,rot)
    }
  }
  // Small fractured rocks in the meadow tie the outcrop into the hillside.
  for(let i=0;i<184;i++){
    const x=rand()*47-23,z=rand()*27-13
    if(!freeGround(x,z))continue
    const h=H(x,z)
    if(h<1||h>9.31||sin(1.45*x+.24*z)<-.35)continue
    const r=.29+rand()*.79
    rot.setFromEuler(new T.Euler(.23+rand()*.33,.32+rand()*.61,-.32+rand()*.13,'YXZ'))
    shingle.add(shapes[6+i%5],slate[i%7],x,h-.07,z,r,.11+.38*r,.76*r,rot)
  }
  for(const sign of [-1,1]){
    for(let j=0;j<36;j++){
      const x=-25.81+rand()*4.96,z=-4.52+sign*(1.64+rand()*2.2)
      const r=.311+rand()*.596
      rot.setFromEuler(new T.Euler(.19,.21+rand()*.43,-.32+rand()*.13,'YXZ'))
      shingle.add(shapes[6+j%5],slate[j%7],x,H(x,z)+.06,z,r,.18+.57*r,.62*r,rot)
    }
  }
  survey(rock)
  survey(shingle)
  const stone=granite()
  const cliffs=rock.mesh(parent,stone,true,true)
  const farCliffs=background.mesh(parent,stone,true,true)
  const chips=shingle.mesh(parent,stone,false,false)
  return dist=>{
    cliffs.visible=dist<115; farCliffs.visible=!cliffs.visible
    chips.visible=dist<124
  }
}

// Small leaf sprays grow on three intersecting planes. Hand-painted value
// variation makes their centres cool and shadows dense, even with the
// low-power preset where real-time shadows are disabled.
function leafMap(rand){
  const canvas=document.createElement('canvas')
  canvas.width=1024; canvas.height=256
  const c=canvas.getContext('2d')
  for(let k=0;k<4;k++){
    c.save()
    c.translate(k*256+128,247)
    const green=(b)=>'rgb('+[b*.96,b,b*.83].join(',')+')'
    if(k===3){
      // Small domes of clustered florets. Keep the edges transparent and
      // alternate the petal angle for an irregular, scalloped outline.
      for(let j=0;j<89;j++){
        const r=Math.sqrt(j/89)*98,a=j*2.4
        const x=r*cos(a), y=r*sin(a)-117
        const value=226+rand()*49-(y+126)*.52
        for(let n=0;n<4;n++){
          const q=a+n*TAU/4
          c.fillStyle='rgb('+[value*.97,value,value].join(',')+')'
          c.beginPath()
          c.ellipse(x+cos(q)*7,y+sin(q)*7,6,9,q+Math.PI*.5,0,TAU)
          c.fill()
        }
        c.fillStyle='#fbe8b7'
        c.beginPath();c.arc(x,y,3.1,0,TAU);c.fill()
      }
      c.restore()
      continue
    }
    // Woodland leaves, grass tussocks and silver-green sea thrift.
    if(k!==1){
      for(let i=0;i<9;i++){
        c.fillStyle=green(99+i*4)
        c.beginPath();c.ellipse((rand()-.5)*86,-62-i*5,43,70,(rand()-.5)*.84,0,TAU);c.fill()
      }
    }
    for(let j=0;j<(k===1?143:65);j++){
      const t=rand()*2-1,h=(1-t*t*.53)*(135+rand()*83)
      const blade=k===1
      const foot=t*(blade?69:35), xx=t*103+rand()*8
      c.fillStyle=green(96+rand()*109)
      c.beginPath(); c.moveTo(foot-4,2)
      c.quadraticCurveTo(foot*.29+xx*.71-9,-h*.66,xx,-h)
      c.quadraticCurveTo(foot*.29+xx*.71,-h*.66,foot+3,2)
      c.fill()
      if(blade)continue
      for(let u=1;u<=7;u++){
        const l=u/7,x=foot*(1-l)+xx*l+(rand()-.5)*10,y=-l*h
        const f=71+140*l+rand()*42
        c.fillStyle=green(f)
        c.beginPath()
        c.ellipse(x,y,4+5*rand(),10+8*rand(),u%2===0?-.79:.95,0,TAU)
        c.fill()
      }
    }
    c.restore()
  }
  const atlas=new T.CanvasTexture(canvas)
  atlas.colorSpace=T.SRGBColorSpace
  return atlas
}
function plants(parent,rand){
  const patch=new Batch(),blossoms=new Batch(),grass=new Batch()
  const leaf=[0x68a855,0x95bd50,0x72a748,0x74a954,0xa7b542,0xa5bb43,0x99be51]
  const petals=[0xfff5db,0xffebd8,0xeeadb8,0xfff7ed,0xffdde3,0xffce66,0xf09379]
  const bloom=new T.OctahedronGeometry(1,0)
  function spray(x,y,z,w,h,col,kind,qty){
    const phase=rand()*TAU
    for(let k=0;k<qty;k++){
      const a=phase+Math.PI*k/qty
      const u=w*cos(a),wz=w*sin(a),dx=.17*wz,dz=-.17*u
      const baseA=v(x-u,y-.08,z-wz),baseB=v(x+u,y-.08,z+wz)
      const topA=v(x-u+dx,y+h,z-wz+dz),topB=v(x+u+dx,y+h,z+wz+dz)
      patch.quad(baseA,baseB,topB,topA,col,kind)
      // A hemispherical normal keeps any one spray uniformly lit.
      const nn=v(.24*cos(a),1,.24*sin(a)).normalize()
      for(let j=1;j<=4;j++)nn.toArray(patch.n,patch.n.length-j*3)
    }
  }
  const atlas=typeof document!=='undefined'?leafMap(rand):null
  for(let j=0;j<5550;j++){
    const x=rand()*54-27,z=rand()*34-17,y=H(x,z)
    if(y<1.27||!freeGround(x,z))continue
    const density=.48+.27*cos(x*.89+z*.18)+.31*sin(z*.94+x*.37)
    const leafy=rand()<density
    const r=leafy?.27+rand()*.44:.22+rand()*.29
    const h=leafy?.31+r*.71:.16+r*.68
    const col=leaf[floor(leaf.length*rand())]
    spray(x,y-.074,z,r,h,col,leafy?(j%2===1?2:0):1,leafy?4:3)
    const flowering=sin(x*.72-z*.41)+.63*cos(z*.82+x*.27)
    if(leafy&&flowering>.51&&rand()<.49){
      const col1=[0x83a7ff,0x9999ff,0x839de6,0xffafc7,0xfff6ea][j%5]
      const rr=.123+rand()*.109
      spray(x+.11,y+h*.59,z,rr,2*rr,col1,3,3)
      if(j%2===0)spray(x-.12,y+h*.58,z-.11,rr*.81,1.67*rr,col1,3,3)
    } else if(leafy&&rand()<.26){
      const tint=petals[floor(petals.length*rand())]
      const off=rand()*TAU
      for(let d=0;d<11;d++){
        const theta=2.4*d+off,rr=r*.11*Math.sqrt(d)
        const px=x+rr*cos(theta),pz=z+rr*sin(theta)
        const height=y+h*(.83+.14*rand())+.06
        grass.quad(v(x-.014,y+h*.3,z),v(x+.011,y+h*.3,z),v(px+.012,height,pz),v(px-.011,height,pz),0x769134)
        blossoms.add(bloom,tint,px,height,pz,.063,.041,.057)
        blossoms.add(bloom,0xefbc46,px,height+.032,pz,.021,.016,.021)
      }
    }
    for(let b=0;b<4;b++){
      const a=rand()*TAU,d=rand()*.51,xx=x+cos(a)*d,zz=z+sin(a)*d
      if(!freeGround(xx,zz))continue
      const c=leaf[floor(leaf.length*rand())],hh=H(xx,zz)-.041
      const length=.23+.26*rand(),dx=.035*cos(a),dz=.035*sin(a)
      grass.quad(v(xx-dx,hh,zz-dz),v(xx+dx,hh,zz+dz),
        v(xx+.12+dx*.27,hh+length,zz+3.3*dx),v(xx+.109,hh+length*.94,zz+3.3*dx),c)
    }
  }
  // Red geraniums beneath the shutters, blue hydrangeas by the door.
  for(const sign of [-1,1])for(const dx of [-1.38,1.38]){
    const x=-4.19+dx,z=-7.27+sign*2.14
    for(let i=0;i<6;i++){
      const u=x-.491+.192*i
      spray(u,9.398,z,.178,.217+rand()*.089,0x67a83a,0,3)
      spray(u+.027,9.567+rand()*.056,z,.094,.205,i%2?0xff6d5c:0xff8165,3,3)
    }
  }
  for(const [x,z] of [[-9.94,-8.18],[-7.98,-4.84]]){
    spray(x,8.981,z,.471,.529,0x66a13c,0,5)
    for(let j=0;j<6;j++){
      const a=j*TAU/6
      spray(x+cos(a)*.244,9.247+rand()*.098,z+sin(a)*.21,.136,.298,j%2?0xa5b7ff:0x899bf3,3,3)
    }
  }
  const lambert=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,map:atlas,alphaTest:.33})
  const wind=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  const time={value:0}
  for(const m of [wind,lambert])m.onBeforeCompile=shader=>{
    shader.uniforms.breezeClock=time
    shader.vertexShader='uniform float breezeClock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.x+=.035*sin(position.x*.7+position.z*.9+2.7*breezeClock)+.023*sin(3.2*position.y+4.*breezeClock);`)
    if(m===lambert)shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      if (!gl_FrontFacing) normal*=-1.;`)
  }
  const shrubs=patch.mesh(parent,lambert,false,false)
  const blades=grass.mesh(parent,wind,false,false)
  const petalsMesh=blossoms.mesh(parent,wind,false,false)
  return (t,d)=>{ time.value=t;shrubs.visible=d<300; blades.visible=d<110; petalsMesh.visible=d<141 }
}

export function createBeacon(scene){
  ground.fill(-32)
  let seed=411974
  function rand(){ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296 }
  const group=new T.Group()
  group.position.set(X,0,Z)
  group.name='Cape light'
  scene.add(group)
  const body=new Batch(),details=new Batch(),metal=new Batch(),bevel=new Batch(),panes=new Batch(),lens=new Batch()
  const windows=new Batch()
  tower(body,metal,details,bevel,panes,lens,windows)
  cottage(body,details,metal,windows)
  paths(body,details,metal,bevel)
  const stone=limewash(),paint=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,metalness:.21,roughness:.41})
  const glass=new T.MeshStandardMaterial({vertexColors:true,roughness:.122,metalness:.26,transparent:true,opacity:.39,envMapIntensity:1.17,depthWrite:false})
  const prism=new T.MeshStandardMaterial({vertexColors:true,emissive:0xffb962,emissiveIntensity:1.1,metalness:.44,roughness:.22})
  body.mesh(group,stone,true)
  metal.mesh(group,paint,true)
  const extra=details.mesh(group,stone,false)
  const rail=bevel.mesh(group,paint,false)
  panes.mesh(group,glass,false,false)
  lens.mesh(group,prism,true,false)
  const rocks=shore(group,rand),flowers=plants(group,rand)
  const interior=new T.MeshStandardMaterial({vertexColors:true,emissive:0xffb054,emissiveIntensity:0,metalness:.34,roughness:.22})
  windows.mesh(group,interior,false,false)
  const mask=new T.CylinderGeometry(.571,.571,1.49,9,1,true,-.66,1.32)
  const shutter=new T.Mesh(mask,new T.MeshStandardMaterial({color:0xa58855,metalness:.74,roughness:.28,side:T.DoubleSide}))
  shutter.position.y=22.12
  group.add(shutter)
  // Glow lives on the glass, restrained by daylight and by the viewing
  // angle to the revolving optic. Depth tests keep it behind the gallery.
  const glow=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
    uniforms:{power:{value:.4}},
    blending:T.AdditiveBlending,transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 p;
      void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      varying vec2 p;
      uniform float power;
      void main(){
        float r=dot(p,p);
        float i=exp(-r*32.)*.21+exp(-r*129.)*.66+exp(-r*582.);
        gl_FragColor=vec4(vec3(1.,.65,.29)*i,power);
      }`
  }))
  glow.renderOrder=10
  group.add(glow)
  const origin=v(X,11,Z), focal=v(X,22.12,Z),axis=v(0,0,0)
  return {
    update(time,camera,dusk=0){
      const dist=camera.position.distanceTo(origin)
      group.visible=dist<1580
      if(!group.visible)return
      flowers(time,dist)
      extra.visible=dist<168; rail.visible=dist<139
      rocks(dist)
      const phase=time*.76
      shutter.rotation.y=-phase
      shutter.visible=dist<83
      const a=phase-Math.atan2(camera.position.z-Z,camera.position.x-X)
      const sweep=pow(abs(cos(a)),38)
      prism.emissiveIntensity=.68+dusk*2.8+sweep*(1.42+11*dusk)
      interior.emissiveIntensity=1.9*smooth(.52,.93,dusk)
      axis.copy(camera.position).sub(focal).normalize()
      const power=(.13+sweep*.17+dusk*(.66+sweep*.75))*(1-smooth(.48,.79,abs(axis.y)))
      glow.material.uniforms.power.value=power
      glow.position.copy(axis).multiplyScalar(1.49)
      glow.position.y+=22.12
      glow.quaternion.copy(camera.quaternion)
      glow.scale.setScalar((3.4+3.2*dusk)*(1+.43*sweep))
    }
  }
}

