import { frontPose, strideAt } from './pose.mjs'

const {headLift}=frontPose

// Normalized, seekable timelines. Every loop is a function of its own clock.
export const encore = {
  'wallet-moths': [5200,.38,'gold'],
  'runaway-cart': [4250,.47,'clay'],
  'endless-receipt': [5500,.53,'lavender'],
  'coin-vacuum': [4900,.382,'rose'],
  'wrecking-coin': [4300,.62,'rose'],
  'coin-fountain': [4600,.58,'sage'],
  'treasure-chest': [4720,.505,'gold'],
  'money-machine': [5400,.56,'sage'],
  'bill-shredder': [5200,.48,'aqua'],
  'money-juggle': [5350,.53,'lavender'],
  'money-magnet': [5600,.659,'sage'],
  'bill-parachute': [4500,.53,'aqua'],
  'coin-treadmill': [4400,.52,'gold'],
}

export function createSlapstick({
  ctx,ink,eye,rose,scarf,greenInk,green,paleGreen,
  gold,goldLight,goldDeep,slate,blue,white,tau,
  at,path,oval,box,art,alpha,spark,shadow,twinkles,label,hoofTip,frontPig,sidePig,
  mix,step,between,keyed,repeat,arc,coinStack,dizzyOrbit,moodAt,
}) {
  const {sin,cos,PI,abs,max,min}=Math
  const leather='#a95840', mahogany='#773d36', trim='#ffe8aa', steel='#d6e5df', red='#d74d52'
  const line=(d,c=ink,w=2.4)=>path(d,null,c,w)
  const windowed=(t,a,b,c,d)=>between(t,a,b)-between(t,c,d)
  const pulse=(t,a,b)=>arc(step(t,a,b))
  const parabola=u=>4*u*(1-u)
  const coin=(x,y,w,t=0)=>art('coin',x,y,w,t*.7,.14+.86*abs(cos(t)))
  const tip=(x,y,r=8)=>hoofTip(x,y,r*1.8)
  function puff(x,y,u,r=18){
    if(u<=0||u>=1)return
    alpha(1-u*u,()=>at(x,y,0,r*arc(u)/20,r*arc(u)/20,()=>{
      path('M-18 6 Q-28 -6 -16 -9 Q-8 -23 3 -14 Q18 -16 17 -4 Q29 0 17 9 Q8 17 0 12 Q-14 19 -18 6Z',white,'#c99985',1.6)
      line('M-12 -4q3 -6 9 -4 M8 6q7 0 6 -6','#eccbb1',2)
    }))
  }
  function impact(x,y,u,r=45){
    if(u<=0||u>=1)return
    at(x,y,.23*u,r*arc(u)/40,r*arc(u)/40,()=>{
      path('M-45 -7L-21 -14L-29 -39L-4 -20L9 -43L16 -19L47 -25L26 -4L45 11L19 14L25 39L3 23L-11 41L-15 19L-48 26L-26 6Z',gold,'#b3612e',2.3)
      path('M-31 -2L-10 -8L-12 -23L4 -10L21 -20L15 0L29 9L7 8L0 21L-7 9L-26 15L-15 4Z',white)
    })
  }
  function sweat(x,y,u,side=1){
    if(u<=0||u>=1)return
    at(x+side*19*u,y-14*parabola(u)+9*u,-side*.8,arc(u),arc(u),()=>{
      path('M0 9 Q-12 -3 0 -13 Q12 -3 0 9Z','#96d5dc',slate,1.8)
      line('M-2 -5l1 -2',white,2)
    })
  }
  function streaks(t,x,y,n=6){
    for(let i=0;i<n;i++){
      const u=repeat(t+i*.384),px=x-110*u,py=y+18*i
      alpha(.65*arc(u),()=>line(`M${px} ${py}h${-26-(i%3)*25}`,i%2?white:goldDeep,2.6))
    }
  }
  function bag(x,y,s=1){
    at(x,y,0,s,s,()=>{
      line('M-26 -53C-29 -108 23 -110 21 -53',mahogany,6)
      path('M-50 -68L34 -68L49 -57L53 0L-36 0L-52 -9Z','#dc9351',mahogany)
      path('M-50 -68L-34 -56L-36 0L-52 -9Z','#b16a41',mahogany)
      path('M-50 -68L34 -68L49 -57L-34 -56Z','#814635',mahogany)
      path('M-34 -56L49 -57L53 0L-36 0Z','#ffc179',mahogany)
      line('M-14 -47C-10 -19 27 -19 28 -47',mahogany,4)
      spark(6,-15,10,white)
    })
  }

  function moths(t){
    const open=windowed(t,.09,.19,.86,.94), flip=windowed(t,.47,.57,.71,.8)
    const shake=sin(t*tau*17)*flip, bob=2*sin(t*tau*2)
    const x=197+shake*5,y=172+bob+7*open+shake*4
    shadow(199,210,77)
    frontPig(197,104+bob,{size:1.04,grip:true,happy:moodAt(t,'smile',[.165,.216,'surprised'],[.458,.519,'sad'],[.928,.995,'smile']),
      glance:1+windowed(t,.19,.246,.46,.532)*(4*sin((t-.22)*16)-1),headTilt:.16*sin(18*t)*open-.055*shake,
      blink:pulse(t,.8,.84)**2,
      feet:[[-24,(97-bob)/1.04],[24,(97-bob)/1.04]],
      left:[(x-246)/1.04,(y-100-bob-2.3*shake)/1.04],right:[(x-148)/1.04,(y-100-bob+2.3*shake)/1.04]})
    // Roll the wallet between his hooves around its horizontal axis.
    const roll=cos(PI*flip)
    box(x-52,y-5,104,11,5,mahogany,ink,2.1)
    at(x,y,.047*shake,1,.94*roll,()=>{
      box(-52,-19-13*open,104,41+11*open,9,mahogany,ink,3)
      oval(0,-10,50,3+14*open,'#492835',leather,3)
      path('M-52 -11Q0 0 52 -11L52 17Q52 26 43 26H-44Q-52 26 -52 17Z',leather,ink,3)
      ctx.setLineDash([4,5]);line('M-46 0V16Q-46 20 -40 20H41Q46 20 46 16V0',trim,1.6);ctx.setLineDash([])
      box(-13,-7,26,20,5,'#c6744b',ink);oval(0,3,5,5,gold,goldDeep)
    })
    for(const dir of [-1,1])tip(x+dir*49,y+4+dir*2.3*shake)
    for(let i=0;i<2;i++){
      const u=step(t,.18+.055*i,.58+.08*i),d=i?-1:1
      if(u<=0||u>=1)continue
      const bx=198+d*(242*u+16*sin(13*u)),by=161-131*sin(PI*.81*u)+13*sin(16*u)
      at(bx,by,d*.4,min(1,8*u),min(1,8*u),()=>{
        for(const j of [-1,1])at(j*2,0,0,j*(.23+.77*abs(cos(u*53))),1,()=>{
          path('M0 0Q13 -23 21 -9Q25 4 7 5Q20 9 10 14Q1 14 0 0Z','#f7dcad',mahogany,2)
          oval(13,-5,3,3,'#bb8960')
        })
        oval(0,2,3,8,mahogany);line('M0 -3Q-1 -11 -6 -11M0 -3Q2 -11 6 -11',ink,1.5)
      })
    }
    for(let i=0;i<4;i++){
      const u=step(t,.56+i*.035,.77+i*.035)
      puff(190+i*6+sin(i)*24*u,163+48*u,u,8+i%2*4)
    }
  }

  function cart(t){
    const rush=between(t,.213,.447),skid=windowed(t,.52,.59,.71,.79)
    const x=t<.23?166-288*(1-t/.23)**2:keyed(t,[[.23,166],[.47,226],[.66,202],[.74,218]])+369*step(t,.74,1)**2
    const bounce=sin(t*tau*10),y=141+2*bounce+5*(x-200)/400
    const wheel=26*t+42*t*t
    for(let i=0;i<4;i++){
      const gx=456-570*repeat(i*.25+t*3)
      line(`M${gx} 213h62m11 0h9`,'#c99573',2)
    }
    alpha(windowed(t,0,.042,.924,.999),()=>streaks(t*6,x-42,y-44))
    shadow(x-24,209,126*windowed(t,0,.04,.94,1))
    const angle=-.04-.12*rush+.2*skid
    at(x,y,angle,1,1,()=>{
      for(const i of [-1,1])at(30+i*43,53,wheel,1,1,()=>{
        oval(0,0,15,15,slate,ink,3);oval(0,0,9,9,steel,ink,2)
        line('M-7 0H7M0 -7V7',slate,2);oval(0,0,3,3,gold,ink,1.5)
      })
      line('M-33 -24L-16 30H80L76 43M-16 30L-13 43',ink,9)
      line('M-33 -24L-16 30H80L76 43M-16 30L-13 43',blue,5)
      at(6,-20,.12*bounce,.73,.8,()=>bag(0,0))
      at(64,-47,.24-.09*bounce,1,1,()=>{
        box(-24,-29,48,61,5,'#83b093',greenInk)
        box(-29,-34,58,13,3,paleGreen,greenInk);box(-5,-34,11,65,0,gold,goldDeep)
      })
      at(34,-42,-.21,1,1,()=>{
        box(-12,-57,24,74,12,'#ffd396',mahogany)
        for(let j=0;j<3;j++)line(`M-8 ${-41+j*14}l10 -5`,leather,3)
      })
      path('M-46 -44H104L85 19H-23Z',steel,ink,3)
      for(let i=0;i<9;i++)line(`M${-36+16*i} -39L${-18+12.4*i} 14`,slate,2.3)
      line('M-31 -21H94M-25 -2H89',slate,2.3)
      const handle='M-71 6H-62Q-56 6 -55 0L-46 -42H106'
      line(handle,ink,9);line(handle,red,5)
    })
    const fly=rush*(1-skid),cycle=5*t+5*t*t
    const run=sin(tau*cycle),float=sin(tau*cycle-.6)
    // Use the actual rotated end of the handle. His shoulder travels
    // with it while the hind legs lag behind the accelerating cart.
    const gx=x-65*cos(angle)-6*sin(angle),gy=y-65*sin(angle)+6*cos(angle)
    const px=gx-48-6*fly+2*skid
    const py=122-15*fly-2*skid-3*run*run*(1-skid)+.45*(gy-148)
    const feet=[-1,1].map(side=>{
      const [dx,dy]=strideAt(cycle+(side>0?.5:0),64,13,.33)
      const ground=(201-py)/.77
      const brace=side<0?-12:43
      const trail=side<0?-56+7*float:1-9*float
      const kick=side<0?74+8*run:89-6*run
      return [mix(mix(side*28+dx,brace,skid),trail,fly),
        mix(ground+dy*(1-skid),kick,fly)]
    })
    frontPig(px,py,{size:.77,glance:4,headTilt:-.13*skid+.06*bounce,
      happy:moodAt(t,'smile',[.259,.317,'surprised'],[.51,.578,'sad'],[.71,.79,'surprised']),blink:skid**3,
      feet,right:[(gx-px)/.77,(gy-py)/.77],left:[-53-18*fly-5*float,51-21*fly+6*run],
      elbows:[-11,13]})
    for(let i=0;i<4;i++){
      const u=repeat(6*t+i*.23)
      puff(px-40*u-i*8,201-14*u,u,skid*20+3)
    }
    sweat(px-36,py-46,pulse(t,.37,.54),-1)
  }

  function receipt(t){
    const pull=windowed(t,.08,.15,.55,.6),hurry=t*t*9+2*t
    const tug=sin(tau*hurry)*pull, bury=windowed(t,.45,.66,.81,.97)
    const depth=between(t,.09,.64)*(1-between(t,.79,.98))
    const px=184-8*tug,py=104+4*tug+23*bury
    const ax=px-59,ay=py+64+13*tug,bx=px+52,by=py+64-15*tug
    shadow(195,211,138)
    frontPig(px,py,{size:1.02,grip:true,happy:moodAt(t,'smile',[.13,.19,'think'],[.33,.402,'surprised'],[.91,.98,'smile']),
      glance:t<.61||t>.94?-4:0,headTilt:tug*.14,blink:t>.59&&t<.64,kick:8*tug,
      left:[(ax-px)/1.02,(ay+3-py)/1.02],right:[(bx-px)/1.02,(by+3-py)/1.02]})
    bag(85,205,.91)
    // A continuous strip threads between his hooves into successive paper folds.
    const strip=`M83 148 Q88 ${ay-43} ${ax} ${ay} C${ax+29} ${ay+12} ${bx-36} ${by-10} ${bx} ${by} Q304 ${by+37} 273 200`
    line(strip,mahogany,29);line(strip,white,25)
    ctx.lineCap='butt'
    ctx.setLineDash([2,5,2,4,3,6]);ctx.lineDashOffset=-hurry*80;line(strip,'#ac867a',15);ctx.setLineDash([]);ctx.lineDashOffset=0;ctx.lineCap='round';
    tip(ax,ay+3,10);tip(bx,by+3,10)
    for(let i=0;i<17;i++){
      const u=between(depth,i*.053,i*.053+.14)
      if(!u)continue
      const x=267+64*sin(3.72*i)-i*4.4,y=202-i*3.75
      at(mix(271,x,u),mix(183,y,u)-45*arc(u),sin(4*i)*.32+1-u,u,u,()=>{
        path('M-64 -10Q-45 -19 -15 -10T37 -10Q71 -13 61 8Q33 14 -6 9T-64 6Z',white,mahogany,2)
        for(let j=-48;j<=44;j+=9)line(`M${j} -5v${8+j%3}`,'#c4a591',1.8)
      })
    }
    if(bury>0)at(194,213,0,1,1,()=>{
      for(let i=0;i<8;i++){
        const u=between(bury,i*.085,.32+i*.085)
        if(!u)continue
        const w=119-i*8
        at(15*sin(i*14),-i*17*u-.8,cos(i*28)*.1,u,u,()=>{
          const d=`M${-w} 1Q${-w-14} -18 -25 -8T${w} -7`
          line(d,ink,28);line(d,white,24)
          ctx.lineCap='butt';ctx.setLineDash([2,7,2,4]);line(d,'#bd9782',13);ctx.setLineDash([]);ctx.lineCap='round'
        })
      }
      if(bury>.87)alpha(step(bury,.87,1),()=>{
        const blink=pulse(t,.704,.738)+pulse(t,.751,.775)
        oval(0,-97,36,14,eye)
        for(const j of [-1,1]){
          oval(13*j,-97,10,12*(1-blink),white)
          oval(13*j+4*sin(51*t),-97,4.5,7*(1-blink),eye)
        }
      })
    })
    sweat(px+54,py-51,step(t,.28,.44))
  }

  function vacuum(t){
    // He braces against the floor, loses his grip, then gets drawn through
    // the rim. The same rim hides his compressed snout on the return trip.
    const on=windowed(t,.09,.23,.602,.68)
    const run=windowed(t,.24,.33,.5,.57),cycle=9*t+6*t*t
    const stride=sin(tau*cycle)
    const resist=pulse(t,.221,.371), skid=between(t,.32,.442)
    const suck=step(t,.406,.594), spit=step(t,.682,.889)
    const burst=parabola(spit), land=pulse(t,.889,.955), pop=pulse(t,.658,.733)
    const gulp=pulse(t,.564,.681),squeeze=windowed(t,.373,.523,.735,.836)
    const nx=420-140*windowed(t,.013,.156,.789,.983)+2*on*sin(119*t)+11*gulp-8*pop
    const ny=121+3*sin(66*t)*on+6*gulp
    const px=91-6*resist+48*skid+265*suck*suck-313*(1-(1-spit)**2)
    const py=mix(157+6*resist,ny+3,skid)+33*spit-57*burst+8*land
    const size=.91
    shadow(109,205,84*(1-.9*skid+.9*spit),6)
    shadow(nx+35,202,69*windowed(t,.03,.156,.789,.96),5)
    // Flexible vacuum hose and a travelling bulge after the last hoof vanishes.
    at(nx,ny,0,1,1,()=>{
      const d='M63 0 C135 0 66 -82 135 -90 L193 -98'
      line(d,ink,43);line(d,slate,37)
      for(let i=0;i<13;i++){
        const u=i/12, v=1-u
        const x=63*v**3+405*v*v*u+198*v*u*u+135*u**3,y=-246*v*u*u-90*u**3
        const angle=Math.atan2(-164*v*u-8*u*u,72*v*v-138*v*u+69*u*u)
        const r=19+12*gulp*Math.exp(-((u-step(t,.56,.69))**2)*22)
        at(x,y,angle,1,1,()=>{oval(0,0,7.8,r,slate,ink,1.7);line(`M-3 ${5-r}Q4 0 -3 ${r-4}`,blue,2.5)})
      }
      at(0,0,0,1+.1*gulp,1+.1*pop,()=>{
        path('M0 -48Q27 -46 58 -21H81V21H58Q25 47 0 48Z',blue,ink,3)
        path('M5 26Q24 21 58 9H79V19H57Q21 45 4 46Z',slate)
        line('M14 -36L54 -15H71',white,3.7)
      })
      oval(0,0,15,51+6*pop,slate,ink,3)
      oval(-3,0,11,43+5*pop,'#344651',ink,2)
    })
    for(let i=0;i<5;i++){
      const u=repeat(6*t+.31*i)
      alpha(on*.9*arc(u),()=>line(`M${nx-152+98*u} ${ny+(i-2)*32}q28 ${(2-i)*14} 48 ${(2-i)*19}`,white,3))
    }
    // The visible aperture has a curved foreground edge. Coins and body
    // share this mask, including on ejection, so nothing floats over the hose.
    ctx.save()
    ctx.clip(new Path2D(`M-300 -200 H${nx-9} V${ny-44} q23 44 0 88 V420 H-300Z`))
    const reach=windowed(t,.28,.428,.718,.9)
    const w=1+.15*reach-.22*squeeze+.10*land
    const h=1-.47*squeeze-.12*resist-.19*land
    const paw=(offset,dx,dy)=>{
      const [swing,lift]=strideAt(cycle+offset,55,10,.36)
      return [dx+run*swing,dy+run*lift]
    }
    const [hx,hy]=paw(.54,11-11*resist-20*reach,45-3*reach)
    if(px<nx+145)sidePig(px,py,{size,widen:w,squash:h,
      tilt:-.035+.085*resist+.065*run*stride+.18*burst-.09*land,
      mood:t<.184||t>.969?'smile':t>.78?'sad':'surprised',
      blink:squeeze>.58||land>.57,headTilt:-.07*on+.11*resist+.09*burst,
      hips:[-49,-25,32],legs:[
        paw(0,-12*resist-33*reach,-12*reach),
        paw(.5,6*resist-28*reach,-8*reach),
        paw(.04,7*resist+17*reach,-7*reach)],
      hand:{fromX:3,fromY:23,x:hx,y:hy,bend:-5}})
    for(let i=0;i<12;i++){
      const ox=193+(i%4)*18+sin(i)*4,oy=192-13*Math.floor(i/4)-5*cos(i)
      const u=step(t,.115+.016*i,.272+.016*i),v=step(t,.732+i*.007,.896+i*.008)
      const f=u<1?u*u:(1-v)**2
      const flight=u<1?u:v
      coin(mix(ox,nx+26,f),mix(oy,ny,f)-(24+i%4*9+(u===1?32:0))*parabola(flight),31,4*PI*(u-v))
    }
    ctx.restore()
    at(nx,ny,0,1,1+pop*.1,()=>{
      line('M-1 -48 C18 -35 18 35 -1 48',ink,9)
      line('M-1 -48 C18 -35 18 35 -1 48',blue,4.5)
      line('M2 -44 Q8 -35 9 -21',white,2.4)
    })
    for(let i=0;i<3;i++){
      const u=step(t,.298+i*.026,.424+i*.026)
      puff(70-25*u+8*i,193-14*u,u,13)
    }
    for(const d of [-1,1]){
      const u=step(t,.686,.807)
      puff(nx-55*u,ny+d*(25+39*u),u,16)
      puff(92+d*(38+26*land),193,step(t,.882,.984),13)
    }
    sweat(px-13,py-44,step(t,.21,.341),-1)
  }

  function wrecking(t){
    const pos=keyed(t,[[0,1.05],[.17,.94],[.34,0],[.485,-1],[.67,0],[.85,1.04],[1,1.05]])
    const x=209+300*sin(pos),y=133-165*(1-cos(pos))
    const carried=windowed(t,.303,.355,.637,.697)
    const fly=step(t,.653,.829),walk=between(t,.818,1),land=pulse(t,.829,.904)
    shadow(180,207,89)
    coinStack(106,201,43,5)
    coinStack(68,207,37,3)
    at(x,y,-pos*.78,1,1,()=>{
      for(let i=0;i<13;i++){
        const w=i%2?4:9
        oval(0,-80-i*22,w,16,null,ink,7)
        oval(0,-80-i*22,w,16,null,slate,3.5)
      }
      box(-17,-85,34,21,5,goldDeep,ink)
      art('coin',0,0,167,.1)
    })
    // Keep the same pose throughout contact, the pendulum arc, and release.
    const px=mix(174+55*between(t,.61,.78)*(1-walk),x-6,carried)
    // Leave headroom for the ears at the end of the swing and on release.
    const air=parabola(fly)
    const size=.94-.22*carried-.1*air
    const py=mix(113-23*air+8*land,y-12+26*pos*pos,carried)
    const reach=windowed(t,.26,.336,.679,.788),flail=sin(tau*t*7)
    const dizzy=windowed(t,.62,.704,.889,.956)
    frontPig(px,py,{size,squash:1-.12*land,
      tilt:-.42*carried+.15*parabola(fly),happy:t>.452&&t<.918?'dizzy':moodAt(t,'smile',[.224,.285,'surprised'],[.82,.88,'smile']),
      headTilt:.104*flail,glance:-3+7*windowed(t,.205,.267,.86,.957),
      feet:[[-25-25*reach,91-16*reach+flail*9],[25+25*reach,91-16*reach-flail*9]],
      left:[-60-11*reach,42-15*reach+9*flail],right:[59+12*reach,40-14*reach-9*flail]})
    if(dizzy)dizzyOrbit(px,py-size*(headLift+64),t*3,dizzy)
    impact(211,123,step(t,.295,.365),81)
    if(t<.24)alpha(pulse(t,0,.24),()=>label('♫',244,84-170*t,32,greenInk))
  }

  function fountain(t){
    const drop=step(t,.055,.192),rumble=windowed(t,.18,.25,.33,.415)
    const spray=windowed(t,.317,.4,.734,.89),wave=sin(tau*t*6)
    const y=110+rumble*(7+sin(161*t)*3)-spray*(7+4*wave)
    const tilt=rumble*.069*sin(159*t)+spray*.08*wave
    const squash=1-.12*rumble
    // The coin slot tilts with the head, then with the whole body.
    const dxSlot=39*sin(tilt),dySlot=(headLift+39*cos(tilt))*squash
    const slotX=200+dxSlot*cos(tilt)+dySlot*sin(tilt)
    const slotY=y+dxSlot*sin(tilt)-dySlot*cos(tilt)
    shadow(200,206,83)
    for(let i=0;i<32;i++){
      const u=step(t,.33+i*.011,.625+i*.011)
      if(!u||u===1)continue
      const dx=(i%2?1:-1)*(98+i*37%99)
      coin(mix(slotX,199+dx,u),slotY+190*u*u-112*parabola(u)*(.55+.32*abs(sin(i*37))),21+i%4*3,13*u+i)
    }
    frontPig(200,y,{tilt,headTilt:tilt,happy:moodAt(t,'smile',[.16,.199,'surprised'],[.37,.42,'happy'],[.829,.906,'smile']),
      squash,kick:wave*16*spray,blink:max(between(rumble,.25,.79),between(spray,.5,.85)),
      left:[-53-14*spray-11*arc(spray),46-20*spray+wave*5],right:[53+14*spray+11*arc(spray),46-20*spray-wave*5]})
    if(t>.018&&t<.192){
      ctx.save()
      ctx.beginPath();ctx.rect(152,-80,96,slotY+80);ctx.clip()
      coin(slotX,-20+(slotY+39)*drop*drop,37,drop*tau)
      ctx.restore()
    }
    for(let i=0;i<21;i++){
      const u=step(t,.33+i*.019,.59+i*.019)
      if(!u||u===1)continue
      const d=i%2?1:-1
      coin(mix(slotX,199+d*(120+i*19%75),u),slotY+221*u*u-(68+20*cos(i))*parabola(u),27+i%4*2,10*u)
    }
    if(rumble)at(200,y,tilt,1,squash,()=>at(0,-headLift,tilt,1,1,()=>{
      for(const d of [-1,1])alpha(rumble,()=>oval(d*41,17,10+rumble*4,6+5*rumble,rose))
    }))
    for(const d of [-1,1]){
      for(let i=0;i<3;i++)alpha(spray*abs(sin(t*21+i)),()=>spark(200+d*(83+i*33),118-68*sin(i*1.4),12+i*2,white))
    }
    impact(slotX,slotY,step(t,.315,.396),43)
  }

  function treasure(t){
    const reach=windowed(t,.04,.138,.856,.96)
    const open=windowed(t,.161,.347,.705,.866)
    const strain=pulse(t,.111,.255),close=pulse(t,.782,.918)
    const reveal=windowed(t,.287,.39,.664,.79)
    const gleam=windowed(t,.349,.433,.647,.716)
    const eyes=gleam+.13*pulse(t,.416,.485)+.045*gleam*sin(tau*5*t)
    const x=107+13*reach+6*strain+7*open
    const y=119+6*strain+5*close-10*open+2*sin(tau*3*t)
    // Project the swinging lid about the fixed back edge of the box.
    // As the lid tips back, the domed outside foreshortens and the lined
    // underside becomes visible. He lifts the brass stay near the hinge.
    const size=.91,cx=270,cy=145,hinge=-11
    const angle=1.86*open
    const lip=hinge+21*cos(angle)-41*sin(angle)
    const halfWidth=81+6*cos(angle),cap=41*(1-between(angle,.18,1.78))
    const gripX=cx-halfWidth-7,gripY=cy+hinge+21*cos(angle)+6*sin(angle)
    const wrist=[mix(49,(gripX-x)/size,reach),mix(58,(gripY-y)/size,reach)]
    shadow(205,209,157)
    at(cx,cy,0,1,1,()=>{
      // Rear rim, stationary hinges and felt lining.
      path('M-87 13L-80 -12H80L87 13Z',mahogany,ink,3)
      if(lip<hinge){
        const inset=halfWidth-8
        path(`M-81 ${hinge} L${-halfWidth} ${lip} H${halfWidth} L81 ${hinge}Z`,leather,ink,3)
        if(hinge-lip>12){
          path(`M-73 ${hinge-5} L${-inset} ${lip+5} H${inset} L73 ${hinge-5}Z`,'#663138',mahogany,2)
          for(const d of [-1,1])line(`M${d*63} ${hinge-5}L${d*(inset-10)} ${lip+5}`,leather,4)
        }
      }
      for(const d of [-1,1]){
        box(d*70-8,hinge-4,16,9,3,gold,goldDeep)
        line(`M${70*d-5} ${hinge-1}h10`,trim,1.7)
      }
      alpha(reveal*.69,()=>{
        for(let j=-3;j<=3;j++)at(0,0,j*.285+.048*sin(16*t),1,1,()=>path('M0 4L-17 -135L17 -135Z',j%2?goldLight:white))
      })
      // Only the occluding edge changes. All of the treasure stays in box
      // coordinates, even during the first and last few degrees of the arc.
      ctx.save()
      ctx.beginPath()
      ctx.rect(-85,lip,170,16-lip)
      ctx.clip()
      art('coins',0,5,174,0,1,.85)
      art('coin',-55,1,33,-.27,1,.68)
      art('coin',53,1,34,.31,1,.73)
      art('coin',-20,5,37,.16,1,.69)
      art('coin',21,3,32,-.26,1,.77)
      ctx.restore()
      if(cap>.1)at(0,lip,0,halfWidth/87,cap/41,()=>{
        path('M-86 0V-13Q-86 -41 -56 -41H56Q86 -41 86 -13V0Z',leather,ink,3)
        line('M-83 -13H83',mahogany,2)
        for(const d of [-1,1])box(d*61-7,-39,14,39,3,gold,goldDeep)
        line('M-49 -35H42',trim,2.5)
      })
      box(-halfWidth-2,lip-5,2*halfWidth+4,10,4,gold,goldDeep)
      line(`M${-halfWidth+4} ${lip-2}H${halfWidth-4}`,goldLight,2)
      const stay=`M${-halfWidth+2} ${lip}L${gripX-cx} ${gripY-cy}`
      line(stay,goldDeep,10);line(stay,gold,6)
      oval(gripX-cx,gripY-cy,6,6,goldLight,goldDeep,2)
      box(-13,lip-6,26,13,4,goldLight,goldDeep)
      box(-87,12,174,50,7,leather,ink,3)
      line('M-83 28H85M-83 44H85',mahogany,2)
      for(const d of [-1,1]){
        box(60*d-8,12,16,49,2,gold,goldDeep)
        oval(60*d,43,3,3,goldDeep)
      }
      box(-90,8,180,10,4,gold,goldDeep)
      box(-90,55,180,10,4,gold,goldDeep)
      box(-15,9,30,25,7,goldLight,goldDeep)
      oval(0,17,5,5,ink);line('M0 17V26',ink,5)
    })
    frontPig(x,y,{size,headTilt:.1*strain-.14*reveal+.064*gleam*sin(tau*3*t),
      happy:moodAt(t,'smile',[.01,.064,'think'],[.195,.252,'surprised'],[.348,.412,'happy'],[.735,.81,'smile']),
      blink:strain**5+close**5,glance:3*reach,coinEyes:eyes,
      left:[-51-14*reveal,52-20*reveal+8*strain],right:wrist,elbows:[-8,17+open*6],
      feet:[[-24-(x-107-8*open)/size,(201-y-6*arc(open))/size],[24+5*reach,(201-y)/size]]})
    twinkles(t,[[214,63,16,.25,white],[327,39,16,.305],[349,99,15,.354,white],
      [84,94,9,.285,white],[138,116,10,.39,white],[261,106,9,.36]])
  }

  function gear(x,y,r,a){
    at(x,y,a,r/24,r/24,()=>{
      for(let i=0;i<8;i++)at(0,0,i*PI/4,1,1,()=>box(-5,-24,10,11,1.5,gold,goldDeep,2))
      oval(0,0,17,17,gold,goldDeep,2)
      oval(0,0,8,8,greenInk,goldLight,3)
    })
  }
  function crank(x,y,a,r=19){
    at(x,y,a,1,1,()=>{
      oval(0,0,13,13,gold,ink)
      line(`M0 0H${r}`,ink,11);line(`M0 0H${r}`,steel,6)
      oval(r,0,9,9,red,ink)
    })
  }
  function machine(t,shred=false){
    const roll=step(t,.21,.708),feed=between(t,.072,.304)
    const a=tau*4*(roll**2*(3-2*roll)),force=windowed(t,.31,.61,.645,.72)
    const snag=shred?windowed(t,.37,.517,.707,.86):0
    const blown=shred?0:windowed(t,.6,.739,.82,.979)
    const shake=sin(t*91)*force
    const mx=251+shake*.75,my=138-2*shake*shake
    const grip=windowed(t,.045,.198,shred?.708:.575,shred?.808:.673)
    // Follow the crank with his weight. The feet brace while the shoulder
    // travels forward and up through the far side of each revolution.
    const lean=4*snag+(8-7*cos(a))*grip
    const px=128-44*blown+lean
    const py=117-14*blown-5*sin(a)*grip+4*snag-11*pulse(t,.731,.85)
    const crankX=-57,crankY=17,radius=13
    const handX=mx+crankX+radius*cos(a+PI),handY=my+crankY+radius*sin(a+PI)
    shadow(188,207,160)
    at(mx,my,0,1,1,()=>{
      for(const d of [-1,1])box(d*44-10,47,20,21,5,slate,ink)
      box(-55,-51,118,107,15,shred?blue:'#72aa77',greenInk,3)
      box(-47,-43,102,88,9,shred?steel:paleGreen,greenInk,2.4)
      box(-61,-60,130,17,6,shred?blue:green,greenInk,3)
      box(-47,-55,100,7,3,greenInk)
      if(shred){
        box(-34,-27,76,35,7,slate,greenInk)
        for(let j=0;j<7;j++)path(`M${j*10-31} -23l5 12l5 -12`,white)
        box(-34,10,76,13,4,greenInk,ink)
      }else{
        gear(-11,-8,26,a);gear(24,14,20,-a*1.25)
        box(57,-30,16,67,6,green,greenInk)
        box(63,-23,9,51,4,greenInk)
        oval(33,-25,10,10,white,ink);line(`M33 -25l${10*force-5} -6`,red,3)
      }
      crank(crankX,crankY,a+PI,radius)
    })
    // The feeder pulls the note into the slot while the same hoof turns
    // the handle. No free-floating second hand or instant change of grip.
    if(feed<1) {
      ctx.save()
      ctx.beginPath();ctx.rect(0,-110,400,my+59);ctx.clip()
      const arrive=between(t,0,.117)
      at(mx+3+3*sin(33*t)*(1-feed),mix(-51,48,arrive)+78*feed,1.57+.05*sin(23*t)*(1-feed),1,1,()=>{
        if(shred){
          box(-36,-23,72,46,2,white,ink)
          for(let i=0;i<4;i++)line(`M-22 ${-13+i*8}h38`,slate,2)
          label('$',24,0,18,greenInk)
        }else art('bill',0,0,84)
      })
      ctx.restore()
    }
    const wrist=[mix(49,(handX-px)/.91,grip),mix(55,(handY-py)/.91,grip)]
    const mood=shred?moodAt(t,'think',[.20,.265,'surprised'],[.321,.392,'sad'],[.873,.957,'think']):
      moodAt(t,'smile',[.308,.397,'happy'],[.581,.675,'surprised'],[.886,.965,'smile'])
    frontPig(px,py,{size:.91,headTilt:sin(a)*.068+.12*snag-.18*blown,glance:3.6,
      blink:shred?pulse(t,.54,.599)**2+pulse(t,.758,.79)**2:blown>.69,happy:mood,
      feet:[[-23+17*blown-lean/.91,(200-py)/.91-24*blown],[23+19*blown-lean/.91,(200-py)/.91-15*blown]],
      left:shred?[-49+13*snag,52-17*snag]:[-49-19*force,47-23*force],
      right:wrist,elbows:[-10,10]})
    if(shred){
      for(let i=0;i<35;i++){
        const u=step(t,.253+i*.01,.503+i*.01)
        if(!u||u===1)continue
        at(mx+4+sin(3*i)*29+(i%3)*41*u,154+104*u*u-(15+i%7*5)*parabola(u),i+u*8,1,1,()=>{
          box(-3,-10,6,22,2,[green,scarf,paleGreen,white][i%4],greenInk,1.2)
        })
      }
      sweat(px-47,py-48,step(t,.355,.484),-1)
      sweat(px-51,py-55,step(t,.68,.82),-1)
    }else{
      for(let i=0;i<22;i++){
        const u=step(t,i===0?.31:.44+i*.011,i===0?.59:.735+i*.011)
        if(!u||u===1)continue
        const sign=i%3?1:-1
        const x=i===0?318+47*u:305+(sign===1?164:-385)*u
        const y=138+110*u*u-(i===0?27:65+i%6*12)*parabola(u)
        art('bill',x,y,63*min(1,u*8),sign*u*5+i*.31,1,.7+.3*abs(cos(i+u*13)))
      }
      impact(300,134,step(t,.545,.638),47)
      puff(54,194,step(t,.705,.92),32)
    }
  }

  function juggling(t){
    const beat=sin(tau*12*t),gather=windowed(t,.632,.756,.861,.993)
    const pant=windowed(t,.777,.811,.862,.925)
    const fall=pulse(t,.701,.802)
    const x=200+4*beat,y=123+2*cos(24*PI*t)+8*fall
    shadow(200,215,71)
    const right=[68+2*cos(tau*12*t),40-8*beat]
    frontPig(x,y,{size:.88,glance:4*beat,headTilt:beat*.11,
      happy:moodAt(t,'smile',[.262,.325,'surprised'],[.69,.75,'happy'],[.883,.959,'smile']),
      blink:pant>.6,kick:12*beat,
      left:[-70+5*pant-3*cos(tau*12*t),39+12*beat-12*pant],right,elbows:[-14,13]})
    const stackX=x+.88*right[0],stackY=y+.88*right[1]
    for(let i=0;i<6;i++){
      const cycle=t*4+i/6,u=repeat(cycle),dx=(i+Math.floor(cycle))%2?-1:1
      const extra=i<3?1:windowed(t,.07*i-.12,.07*i-.05,.85,.976)
      if(!extra)continue
      const h=i===5?120:103+13*cos(i)
      let ox=200+dx*62*(2*u-1),oy=149-h*parabola(u)
      if(i>=3&&t<.55)ox+=dx*(1-extra)*198
      const px=mix(ox,stackX,gather),py=mix(oy,stackY-10-i*9,gather)
      const rot=(1-gather)*u*tau*dx
      if(i===3)art('bill',px,py,65*extra,rot,1,1-.5*gather)
      else if(i===4)at(px,py,rot+gather*PI/2,extra,extra,()=>{
        box(-12,-25,24,50,2,white,ink)
        for(let j=0;j<5;j++)line(`M-7 ${7*j-16}h13`,leather,2)
      })
      else art('coin',px,py,extra*(i===5?44:29),rot,1,.95-.56*gather)
    }
    sweat(x-44,y-56,step(t,.46,.59),-1)
    twinkles(t,[[304,83,14,.63,white],[281,106,9,.68]])
  }

  function magnet(t){
    // A travelling cycle. A loaded magnet leaves the frame intact before
    // the next empty one enters. Every piece flies in from screen right.
    const enter=1-(1-step(t,0,.202))**2,walk=step(t,.735,1)**2
    const lift=windowed(t,.175,.267,.614,.778)
    const effort=windowed(t,.275,.631,.825,.97)
    // Progress comes from distance travelled, including the slower final
    // step on entry. In stance the world-space hoof stays on one floor spot.
    const cycles=4*enter+6*walk,gait=tau*cycles,stride=sin(gait)
    const moving=1-between(cycles,3.74,4)+between(cycles,4,4.26)
    const loaded=between(t,.27,.636)
    let recoil=0
    // Each coin lands against a pole or an earlier coin. Store its resting
    // position, face angle and diameter in the moving magnet's local space.
    const coins=[
      [64,-29,.18,31],[64,29,-.17,31],[80,-45,-.36,28],[80,44,.42,29],
      [72,9,.31,31],[72,-12,-.53,29],[88,-1,.04,30],[87,-27,.3,33],
      [87,27,-.15,33],[106,41,.27,28],[106,-41,-.24,28],[107,5,-.36,32],
      [113,-19,.14,32],[116,25,.45,31],[134,-1,.18,33],
    ]
    for(let i=0;i<coins.length;i++){
      const age=t-.31-.023*i
      if(age>0)recoil+=sin(112*age)*Math.exp(-age*57)
    }
    const x=-161+265*enter+8*loaded+356*walk+3*recoil
    const y=119+6*effort+2*recoil-4*stride*stride
    const size=.91,mx=x+94,my=y+36-10*lift+8*loaded+4*recoil
    const tilt=-.13*lift+.106*loaded+.03*recoil+.049*stride
    const wrist=[(mx-32*cos(tilt)-x)/size,(my-32*sin(tilt)-y)/size]
    for(let i=0;i<3;i++){
      const u=repeat(2*t+i/3)
      alpha(.45*arc(u),()=>line(`M${390-u*460} 211h39m10 0h9`,'#618c66',2))
    }
    shadow(x+62,210,(112+29*loaded)*windowed(t,0,.048,.915,1))
    const feet=[-1,1].map(side=>{
      const [dx,dy]=strideAt(cycles+.2+(side>0?.5:0),walk?356/6:265/4,12)
      return [side*27+(dx-3*recoil-8*loaded)/size,(201+moving*dy-y)/size]
    })
    frontPig(x,y,{size,glance:3.6,happy:moodAt(t,'smile',[.158,.222,'happy'],[.433,.508,'surprised'],[.845,.921,'smile']),
      headTilt:-.09*lift+.099*effort+.049*stride,
      blink:pulse(t,.62,.665)**2,left:[-53-11*effort-6*stride,53-19*effort+11*stride],
      right:wrist,elbows:[-8,15],feet,gripRight:true})
    at(mx,my,tilt,1,1,()=>{
      const shape='M42 -29H-3C-42 -29 -42 29 -3 29H42'
      line(shape,ink,28);line(shape,red,22)
      line('M11 -36H-3Q-19 -36 -28 -21','#ffa08d',3.6)
      for(const d of [-1,1]){
        box(27,d*29-12,25,24,3,steel,ink)
        line(`M33 ${d*29-8}h13`,white,3.3)
        alpha(lift*(1-loaded),()=>path(`M58 ${d*29}l21 -17l-5 15l24 -3l-31 20l4 -14Z`,gold,goldDeep,1.5))
      }
      tip(-32,0,8.4)
      for(const [i,[dx,dy,a,diameter]] of coins.entries()){
        const end=.31+.023*i,u=step(t,end-.124,end)
        if(!u)continue
        const ease=u*u
        const sx=288+(i%4)*15,sy=-95+(i*91%180)
        const ox=mix(sx,dx,ease),oy=mix(sy,dy,ease)+10*sin(i*4)*parabola(u)
        const angle=a+(1-u)*7*(i%2?1:-1)
        if(u<1)alpha(parabola(u)*.6,()=>line(`M${ox+20} ${oy}l35 ${(sy-dy)*.13}`,white,2.7))
        art('coin',ox,oy,diameter,angle,1,.2+.8*abs(cos((1-u)*tau)))
        const glint=pulse(t,end,end+.036)
        if(glint) spark(dx-7,dy-9,10*glint,white)
      }
    })
    sweat(x-37,y-57,step(t,.63,.749),-1)
  }

  function parachute(t){
    const fall=step(t,0,.235),catchAir=windowed(t,.212,.273,.78,.885)
    const glide=between(t,.3,.824),sway=sin(4*PI*t),leave=step(t,.858,1)
    const px=151+96*glide+27*sway*catchAir+271*leave*leave
    const py=-104+244*fall*fall-11*pulse(t,.226,.394)+5*glide+4*sin(20*t)*catchAir-13*abs(sin(47*t))*leave
    const cx=px-29*sway*catchAir,cy=py-94-7*catchAir
    const yank=pulse(t,.13,.24)
    const reach=63+2*catchAir,gripY=28+16*yank
    for(let i=0;i<2;i++){
      const cx=i?340:56,cy=285-360*repeat(t+i*.46)
      alpha(.68,()=>path(`M${cx-41} ${cy}q-5 -22 22 -19q12 -33 36 -7q19 -3 24 13q19 9 0 13Z`,white))
    }
    shadow(232,212,51*glide*(1-leave),5)
    if(t<.26)for(let i=0;i<5;i++)line(`M${74+i*40} ${py-63-i%2*34}v-58`,white,3)
    if(catchAir>.005){
      for(const side of [-1,1]){
        const dx=side*catchAir, angle=-.17*sway*catchAir
        const hx=side*reach*.69,hy=gripY*.69
        const handX=px+hx*cos(angle)-hy*sin(angle),handY=py+hx*sin(angle)+hy*cos(angle)
        alpha(min(1,catchAir*2),()=>line(`M${cx+dx*109} ${cy+27*catchAir}L${handX} ${handY}L${cx+dx*48} ${cy+15*catchAir}`,greenInk,2))
      }
      // Curve the actual bill over the canopy in vertical strips.
      at(cx,cy,.105*sway,catchAir,catchAir,()=>{
        for(let j=0;j<60;j++){
          const u=(j+.5)/60*2-1
          ctx.save()
          ctx.beginPath();ctx.rect(-120+4*j,-69,4.4,157);ctx.clip()
          art('bill',0,29*u*u,244,0,1,.74)
          ctx.restore()
        }
        line('M-109 47Q-56 -7 0 30Q57 -7 109 47',greenInk,2.5)
      })
    }
    const stride=sin(47*t),float=sin(47*t-.72)
    const land=between(t,.76,.84),run=between(t,.85,.95)
    const feet=[-1,1].map(side=>{
      const [dx,dy]=strideAt(6*leave*leave+(side>0?.5:0),271/(6*.69),14,.33)
      const hangX=side*30+11*float+6*sway
      const hangY=90-side*9*stride+3*float
      return [mix(hangX,side*28+run*dx,land),mix(hangY,(206-py+dy*run)/.69,land)]
    })
    frontPig(px,py,{size:.69,tilt:-.17*sway*catchAir,happy:t<.26?'surprised':'happy',
      headTilt:.1*sway,glance:4*stride,blink:t>.25&&t<.29,
      left:[-reach,gripY],right:[reach,gripY],
      feet})
    if(t<.245){
      const ringX=px+reach*.69,ringY=py+gripY*.69
      line(`M${px+25} ${py+39}Q${px+49} ${py+44} ${ringX} ${ringY}`,greenInk)
      oval(ringX,ringY,9,8,null,red,4)
    }
    for(const j of [-1,1])puff(244+47*j,207,step(t,.776,.901),17)
  }

  function wheel(t){
    const speed=between(t,.19,.75),cycles=t*3+8*t**3,phase=tau*cycles
    const s=sin(phase),x=198-317*(1-step(t,0,.23))**2+320*step(t,.764,1)**2
    const y=114-3*s*s,radius=99
    for(let i=0;i<4;i++)line(`M${452-533*repeat(3*t+i/4)} 216h45m10 0h12`,'#ca9756',2)
    shadow(x,215,95)
    at(x+6,y,phase*.25,1,1,()=>art('coin',0,0,219))
    oval(x,y,radius,radius,gold,goldDeep,4)
    oval(x,y,86,86,'#d98e39',goldLight,5)
    alpha(.5,()=>art('coin',x,y,164,phase*.2,1,1))
    for(let i=0;i<42;i++){
      const a=phase*.25+i*tau/42
      line(`M${x+91*cos(a)} ${y+91*sin(a)}l${6*cos(a)} ${6*sin(a)}`,i%3?goldDeep:white,2.2)
    }
    const slip=between(t,.677,.828)
    at(x,y,-slip*3.2,1,1,()=>{
      // The running surface is a circle. Project each contact onto its
      // inner rim, then undo the torso bounce before bending the legs.
      const lift=5*(1-cos(2*phase-1.1))*.5
      const bodyY=34-lift,scale=.74,track=76
      const hoofOnRim=(center,offset)=>{
        const [travel,height]=strideAt(cycles+offset,tau*track/4,12,.29)
        const angle=center+travel/track
        return [((track+height)*sin(angle)+3)/scale,((track+height)*cos(angle)-bodyY)/scale]
      }
      const hips=[-42,-33]
      const legs=hips.map((hip,i)=>{
        const [hx,hy]=hoofOnRim(-.42+.07*i,.5*i)
        return [hx-hip,hy-44]
      })
      const [hx,hy]=hoofOnRim(.26,.54)
      sidePig(-3,bodyY,{size:scale,headTilt:-.06+.047*sin(2*phase-.8),mood:speed>.5?'surprised':'smile',
        blink:slip>.2,hips,legs,hand:{fromX:22,fromY:26,x:hx,y:hy,bend:-8},
        rearHand:hoofOnRim(.32,.04)})
    })
    if(speed>.2)alpha(1-between(t,.88,.998),()=>streaks(t*8,x-85,67,5))
    for(let i=0;i<3;i++){
      const u=repeat(7*t+i/3)
      puff(x-39-47*u,204-17*u,u,8+speed*11)
      sweat(x+19,y-5,u,-1)
    }
    alpha(.6,()=>line(`M${x-76} ${y-50}q22 -36 61 -39`,white,4))
  }

  return {
    'wallet-moths':moths,'runaway-cart':cart,'endless-receipt':receipt,'coin-vacuum':vacuum,
    'wrecking-coin':wrecking,'coin-fountain':fountain,'treasure-chest':treasure,
    'money-machine':t=>machine(t),'bill-shredder':t=>machine(t,true),'money-juggle':juggling,
    'money-magnet':magnet,'bill-parachute':parachute,
    'coin-treadmill':wheel,
  }
}
