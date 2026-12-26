/* Sir Pennysworth's scenes use a 400 × 232 drawing area and transparent backgrounds. */
import { armPose, fitArm, frontPose, kickFeet, localFoot } from './pose.mjs'
import { encore, createSlapstick } from './slapstick.mjs'

export const pennysworthMoments = {
  ...Object.fromEntries(Object.entries(encore).map(([id,[duration,poster,tone]])=>
    [id,{duration,poster,tone,once:false}])),
  'slot-dance': { duration: 3720, poster: 0.292, once: false, tone: 'sage' },
  'bill-rain': { duration: 3600, poster: 0.42, once: false, tone: 'sage' },
  'cash-bath': { duration: 6880, poster: 0.084, once: false, tone: 'aqua' },
  'thinking-chart': { duration: 4380, poster: 0.63, once: false, tone: 'lavender' },
  'portrait-bill': { duration: 3800, poster: 0.51, once: false, tone: 'sage' },
  'coin-flip': { duration: 1910, poster: 0.35, once: false, tone: 'gold' },
  'giant-coin': { duration: 1450, poster: 1, once: true, tone: 'rose' },
  'bill-airplane': { duration: 3020, poster: 0.63, once: false, tone: 'aqua' },
  'bill-surf': { duration: 3880, poster: 0.25, once: false, tone: 'aqua' },
  'coin-mountain': { duration: 3380, poster: 0.732, once: false, tone: 'gold' },
  'coin-pile-dizzy': { duration: 3340, poster: 0.6, once: false, tone: 'gold' },
  'cash-register': { duration: 3500, poster: 0.45, once: false, tone: 'clay' },
  'cash-hoof-dance': { duration: 3260, poster: 0.42, once: false, tone: 'sage' },
  'cash-hoof-alternating': { duration: 3620, poster: 0.34, once: false, tone: 'sage' },
  'empty-satchel': { duration: 3650, poster: 0.5, once: false, tone: 'gold' },
  'gold-dance': { duration: 3590, poster: 0.39, once: false, tone: 'gold' },
};

export async function createPennysworthRenderer(canvas, sources, payment = '') {
  const assets = Object.fromEntries(await Promise.all(Object.entries(sources).map(async ([id, source]) => {
    const image = new Image();
    image.src = source;
    await image.decode();
    return [id, image];
  })));
  const ctx = canvas.getContext('2d');
  const W = 400, H = 232;
  const ink = '#71363c', eye = '#41272b', pink = '#ffb4c3', rose = '#f48da3';
  const lightPink = '#ffe2e8', hoof = '#d96f87', shade = '#f7a9b8';
  const scarf = '#49852e', scarfShade = '#38682a';
  const gold = '#f6bd4e', goldLight = '#ffe395', goldDeep = '#a7622d';
  const paper = '#fff5e3', greenInk = '#254b39', green = '#9cbd72', paleGreen = '#dce5a5';
  const slate = '#526b73', blue = '#a1c8c6', white = '#fff9ec';
  const tau = Math.PI * 2;
  const paths = new Map();

  const mix = (a, b, t) => a + (b - a) * t;
  const step = (t, from, until) => Math.max(0, Math.min(1, (t - from) / (until - from)));
  const smooth = t => t * t * (3 - 2 * t);
  const easeOut = t => 1 - (1 - t) ** 3;
  const arc = t => Math.sin(Math.PI * t);
  const between = (t, from, until) => smooth(step(t, from, until));
  const repeat = t => ((t % 1) + 1) % 1;
  // Shape-preserving cubic Hermite interpolation. Carry velocity through
  // passing poses, easing to a stop only at holds and direction changes.
  function keyed(t, points) {
    if(t<=points[0][0])return points[0][1];
    const tangent=i=>{
      if(!i||i===points.length-1)return 0;
      const [a,x]=points[i-1], [b,y]=points[i], [c,z]=points[i+1];
      const left=(y-x)/(b-a),right=(z-y)/(c-b);
      if(left*right<=0)return 0;
      const w1=2*(c-b)+b-a,w2=c-b+2*(b-a);
      return (w1+w2)/(w1/left+w2/right);
    };
    for (let i=1;i<points.length;i++) {
      const [end,value]=points[i];
      if (t<=end) {
        const [start,previous]=points[i-1];
        const dt=end-start, u=(t-start)/dt;
        return mix(previous,value,smooth(u))+dt*u*(1-u)*((1-u)*tangent(i-1)-u*tangent(i));
      }
    }
    return points.at(-1)[1];
  }

  function path(d, color, stroke, width = 2.4) {
    let shape = paths.get(d);
    if (!shape) {
      shape = new Path2D(d);
      if (paths.size < 180) paths.set(d, shape);
    }
    if (color) { ctx.fillStyle = color; ctx.fill(shape); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(shape); }
  }
  function oval(x, y, rx, ry, fill, stroke, width = 2.1) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(.01, rx), Math.max(.01, ry), 0, 0, tau);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
  }
  function box(x, y, w, h, corner, fill, stroke, width = 2.2) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, corner);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
  }
  function at(x, y, a, sx, sy, draw) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.scale(sx, sy);
    draw();
    ctx.restore();
  }
  function alpha(opacity, draw) {
    ctx.save();
    ctx.globalAlpha *= Math.max(0, Math.min(opacity, 1));
    draw();
    ctx.restore();
  }
  function label(value, x, y, size, fill = ink, family = 'Arial') {
    ctx.font = `bold ${size}px ${family}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = fill;
    ctx.fillText(value, x, y);
  }
  function art(id, x, y, width, angle = 0, sx = 1, sy = 1) {
    const image = assets[id];
    const h = width * image.naturalHeight / image.naturalWidth;
    at(x, y, angle, sx, sy, () => ctx.drawImage(image, -width / 2, -h / 2, width, h));
  }
  function spark(x, y, r, color = goldLight) {
    const d = Math.max(.1, r);
    path(`M${x} ${y-d} Q${x+d*.16} ${y-d*.16} ${x+d} ${y} Q${x+d*.16} ${y+d*.16} ${x} ${y+d} Q${x-d*.16} ${y+d*.16} ${x-d} ${y} Q${x-d*.16} ${y-d*.16} ${x} ${y-d}Z`, color);
  }
  function shadow(x, y, width, depth = 8) {
    alpha(.14, () => oval(x, y, width, depth, ink));
  }
  function twinkles(t, points) {
    points.forEach(([x, y, radius, start, color = goldLight]) => {
      const progress=step(t,start,Math.min(1,start+.47));
      if(progress>0&&progress<1) alpha(arc(progress),()=>spark(x,y,radius*arc(progress),color));
    });
  }
  function hoofTip(x,y,width,angle=0,far=false) {
    at(x,y,angle,width/15,width/15,()=>{
      path('M-8 -3 Q-7 -7 0 -7 Q7 -7 8 -3 C11 6 5 9 0 7 C-5 9 -11 6 -8 -3Z',
        far?'#bf566e':hoof,ink,2.2);
      path('M0 7 Q-1 5 0 3',null,ink,1.7);
      if(!far)path('M-5 -2 q1 -2 3 -2',null,'#ffa9b8',1.6);
    });
  }

  // Split at the midpoint to give the upper limb a little more volume.
  function traceLimb([x,y],[ex,ey],[tx,ty],width,color,border=0) {
    const ax=(x+ex)/2,ay=(y+ey)/2,bx=(ex+tx)/2,by=(ey+ty)/2;
    const mx=(ax+bx)/2,my=(ay+by)/2;
    ctx.strokeStyle=color;
    ctx.lineWidth=width+border;
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.quadraticCurveTo(ax,ay,mx,my);
    ctx.stroke();
    ctx.lineWidth=width*.92+border;
    ctx.beginPath();
    ctx.moveTo(mx,my);
    ctx.quadraticCurveTo(bx,by,tx,ty);
    ctx.stroke();
  }
  function limb(root,elbow,tip,width,far=false) {
    traceLimb(root,elbow,tip,width,ink,4.8);
    traceLimb(root,elbow,tip,width,far?'#e996a9':shade);
  }
  // Ink the arms behind the torso, then carry the skin through its edge.
  // This gives the shoulder and belly a single uninterrupted silhouette.
  function outlineArm({root,elbow,hand},width) {
    traceLimb(root,elbow,hand,width,ink,5);
  }
  function fillArm({root,elbow,hand},width) {
    traceLimb(root,elbow,hand,width,shade);
  }
  // Only the forearm comes in front of the scarf or cheek. Extend the
  // skin back into the upper arm to leave the inside of the joint open.
  function forearm({root,elbow,hand},width,visible=1,start=.31) {
    for(const border of [5,0]){
      const u=mix(1,border ? start : 0,visible);
      const x=mix(elbow[0],hand[0],u),y=mix(elbow[1],hand[1],u);
      ctx.strokeStyle=border?ink:shade;
      ctx.lineWidth=(width*.92+border)*visible;
      ctx.beginPath();
      ctx.moveTo(mix(mix(root[0],elbow[0],u),x,u),mix(mix(root[1],elbow[1],u),y,u));
      ctx.quadraticCurveTo(x,y,...hand);
      ctx.stroke();
    }
  }

  function leg(root,foot,bend,width,far=false) {
    const [x,y]=root,[tx,ty]=foot;
    const length=Math.hypot(tx-x,ty-y);
    const flex=Math.tanh(bend/13)*Math.min(14,length*.48);
    const knee=[(x+tx)/2+flex,(y+ty)/2+Math.abs(flex)*.34];
    limb(root,knee,foot,width,far);
    // Ease the toe into the direction of a kick as the leg extends.
    const pitch=.76*Math.atan2(x-tx,Math.max(7,ty-y))*between(length,9,34);
    hoofTip(tx,ty,width,pitch,far);
  }

  // In head space the muzzle ends at y=28.6. The mouth curves stay
  // below y=31 and above the chin, including in-between expressions.
  const mouths={
    // half width, corners, top and bottom control heights, worried brow, wide eyes
    smile:[13,34,43,43,0,0], think:[8,37,33,33,0,0], sad:[11,40,30,30,1,0],
    happy:[14,33,37,58,0,0], surprised:[6.6,39,26,52,0,1], dizzy:[9,38,31,50,0,0],
  };
  function moodAt(t,initial,...beats){
    let from=initial;
    for(const [start,end,to] of beats){
      if(t<=start)return from;
      if(t<end)return {from,to,u:between(t,start,end)};
      from=to;
    }
    return from;
  }
  function expression(w,y,upper,lower){
    const gap=lower-upper;
    const shape=`M${-w} ${y} Q0 ${upper} ${w} ${y}`;
    if(gap<.01)path(shape,null,ink,2.7);
    else{
      // Round the lips as the small surprised O opens.
      const round=(1-between(w,6.6,10))*between(gap,0,20);
      const cx=w*(1/3+round*.63);
      const top=mix(y,upper,2/3),bottom=mix(y,lower,2/3);
      path(`M${-w} ${y} C${-cx} ${top} ${cx} ${top} ${w} ${y} C${cx} ${bottom} ${-cx} ${bottom} ${-w} ${y}Z`,eye,ink,2.1);
      if(w>9)alpha(between(gap,6,17)*between(w,9,13),()=>{
        const center=(lower+y)*.5;
        path(`M-6 ${center-2.5} Q0 ${center-7} 6 ${center-2.5} Q0 ${center+.8} -6 ${center-2.5}Z`,'#ff90a2');
      });
    }
  }
  function head(mood='smile',glance=0,blink=false,coinEyes=0,profile=0) {
    const {from,to,u}=typeof mood==='string'?{from:mood,to:mood,u:0}:mood;
    const features=mouths[from].map((value,i)=>mix(value,mouths[to][i],u));
    const [,,,,worry,surprise]=features;
    path('M-52 -14 C-72 -24 -68 -52 -54 -57 Q-37 -63 -24 -45 M24 -45 Q39 -69 54 -56 C69 -45 63 -27 54 -13', shade, ink, 3.1);
    path('M-53 -31 Q-61 -48 -51 -49 L-36 -40Z M34 -40 Q47 -55 53 -46 L52 -32Z', hoof);
    path('M-61 7 C-63 -27 -40 -45 -4 -46 C31 -49 61 -29 62 5 C64 37 39 53 2 54 C-35 55 -60 39 -61 7Z', pink, ink, 3.1);
    if(profile<1)alpha(1-profile,()=>{
      path('M-18 -36 Q-3 -41 12 -39', null, ink, 5.3);
      path('M-18 -37 Q-3 -42 12 -40', null, '#a45362', 1.5);
    });
    path('M-55 24 Q-40 51 0 51 Q39 51 56 23 Q39 45 0 46 Q-37 45 -55 24Z','#ffabba');
    const closed=Number(blink);
    for(const d of [-1,1]){
      // The far eye and cheek disappear around the contour on a turn.
      const visible=d<0?1:1-between(profile,.24,.8);
      if(!visible)continue;
      const cheek=mix(d*41,d<0?16:55,profile),orbit=mix(d*24,d<0?28:55,profile);
      at(cheek,17,0,visible,1,()=>{
        oval(0,0,10,6.5,rose);
        path('M-2 -2 l-2 4 M4 -2 l-2 4',null,hoof,1.4);
      });
      at(orbit,-9*profile,0,visible,1,()=>{
        if(mood==='dizzy'){
          at(0,-3,0,d,1,()=>path('M-7 4 C-15 -9 10 -16 9 -1 C8 11 -6 8 -5 0 Q-4 -6 3 -3 Q6 1 1 2',null,ink,2.6));
          return;
        }
        const gx=Math.max(-4,Math.min(4,glance));
        at(0,-13-4*surprise-worry-7*coinEyes,0,d,1,()=>{
          path(`M-6 ${-6*worry} Q0 ${6*worry-5} 7 ${2*worry}`,null,ink,2.35);
        });
        const openness=(1-between(closed,0,.84))*(1-coinEyes);
        if(openness>.001)at(gx,-1,0,1,openness,()=>{
          oval(0,0,4.6,6+1.3*surprise,eye);
          oval(1.2,-2.1,1.5,1.85,white);
        });
        if(closed>.55)alpha(between(closed,.55,.95),()=>at(0,0,0,1,1,()=>{
          path(mood==='happy'?'M-7 2 Q0 -6 7 2':'M-7 0 Q0 5 7 0',null,ink,2.8);
        }));
        if(coinEyes>0)art('coin',d*2,-4,32*coinEyes,d*(1-coinEyes)*1.1);
      });
    }
    at(65*profile,-10*profile,0,1-.43*profile,1,()=>{
      oval(0,16,17.4,11.5,rose,ink,2.2);
      path('M-11 11 Q-7 7 -1 8',null,'#ffccd4',2.3);
      for(const d of [-1,1])oval(d*6.3+profile*2,16,2.2,4,'#913e52');
    });
    // In a three-quarter view the muzzle swings past the near corner
    // of the smile. Keep the lips lower and foreshortened during the turn.
    const turning=4*profile*(1-profile);
    at(37*profile-6*turning,-9*profile+3*turning,-.18*profile,
      1-.16*profile-.12*turning,1-.12*profile,()=>expression(...features));
    path('M-44 -23 l4 -4 M-35 -30 l2 -2', null, lightPink, 3.7);
  }
  const {headLift,shoulderX,shoulderY}=frontPose;
  function frontPig(x, y, options = {}) {
    const { size = 1, tilt = 0, squash = 1, happy = 'smile', glance = 0, blink = false,
      left = [-48,31], right = [48,31], kick = 0, feet, knees = [-5,5], elbows = [-9,9],
      headTilt = 0, hands, pocket = false, headOnly = false } = options;
    const profile=options.profile??0;
    const stance=feet??kickFeet(kick);
    at(x, y, tilt, size * (options.widen??1), size * squash, () => {
      if (headOnly) {
        at(0,0,headTilt,1,1,() => head(happy,glance,blink,options.coinEyes));
        return;
      }
      const p=profile,front=1-p;
      // The chin and scarf rise together from the front. Blend back into
      // the side view's original head, scarf and hip positions during turns.
      const headY=mix(-headLift,-8,p),scarfY=mix(-headLift,-23,p);
      const hipY=60-35*profile;
      at(-4*front-26*p,10*front-46*p,0,1,1,()=>path('M-38 56 C-56 66 -67 53 -58 48 Q-51 45 -50 51 Q-51 55 -56 53',null,ink,3));
      // The far foot and foreleg turn behind the belly. Draw the hooves
      // with their legs so a kick can't leave a free-floating spot on top.
      for(const i of [1,0]) {
        const hip=[(i?21:-21)-(i?43:28)*profile,hipY];
        leg(hip,stance[i],knees[i],17-3*profile);
      }
      const arms=[left,right].map((hand,i)=>hand&&armPose(i?1:-1,hand,elbows[i],profile));
      at(6*p,scarfY,0,1-.36*p,1,()=>path(
        'M-36 43 Q-65 36 -64 50 Q-53 59 -39 49 Q-56 56 -57 65 Q-44 69 -30 53',scarf,ink,2.4));
      for(const arm of arms)if(arm)outlineArm(arm,17);
      // The back rounds up as he turns. The same feet stay on the same
      // hips through the entire pivot, including the tucked airborne pose.
      const point=(x,y,sideX,sideY)=>[mix(x,sideX,p),mix(y,sideY,p)];
      ctx.beginPath();
      ctx.moveTo(...point(-31,6,-60,-24));
      ctx.bezierCurveTo(...point(-48,12,-76,-5),...point(-64,48,-66,20),...point(-44,67,-57,28));
      ctx.bezierCurveTo(...point(-27,86,-40,47),...point(27,86,7,47),...point(44,67,28,30));
      ctx.bezierCurveTo(...point(64,48,52,15),...point(48,12,43,-20),...point(31,6,32,-26));
      ctx.quadraticCurveTo(...point(0,-6,-11,-51),...point(-31,6,-60,-24));
      ctx.closePath();
      ctx.fillStyle=shade;ctx.fill();
      ctx.strokeStyle=ink;ctx.lineWidth=3;ctx.stroke();
      if(p>.2)alpha(between(p,.2,.9),()=>at(0,48*(1-p),0,1,1,()=>{
        path('M-48 -31 Q-36 -38 -20 -34',null,ink,5.4);
        path('M-52 -21 Q-42 -27 -35 -26',null,lightPink,3);
      }));
      // Keep a crease at the elbow when a folded arm overlaps the belly.
      for(const arm of arms)if(arm){
        if(front)forearm(arm,17,front,.4);
        fillArm(arm,17);
      }
      if(front)alpha(front,()=>at(-7*p,mix(frontPose.bellyY,15,p),0,1-.3*p,1-.35*p,()=>{
        oval(0,0,29,frontPose.bellyRadiusY,'#ffc4ca');
        if(!pocket)path('M-4 4 Q0 8 4 4',null,hoof,2);
      }));

      at(6*p,scarfY,0,1-.36*p,1,()=>{
        path('M-38 43 Q0 58 38 43 Q28 65 1 73 Q-20 63 -38 43Z', scarf, ink, 2.5);
        path('M-23 52 Q0 63 23 53 Q0 67 -23 52Z', scarfShade);
      });
      if(pocket) {
        path('M-21 65 Q-8 68 6 63 L6 78 Q-5 84 -19 76Z','#70944b',ink,1.65);
        path('M-20 67 Q-8 70 5 65',null,'#bacb82',1.4);
      }
      const [near,far]=arms;
      if(far&&p>0)hoofTip(...far.hand,15,far.angle);
      at(44*p,headY,headTilt,1-.30*p,1-.18*p,()=>head(happy,glance,blink,options.coinEyes,p));
      if(options.crossBody)for(const arm of arms)if(arm){
        const cross=1-between(Math.abs(arm.hand[0]),32,41);
        if(cross)forearm(arm,17,cross);
      }
      if(near&&p>0)forearm(near,17,between(p,0,.65));
      // Props with a visible grip draw the hoof on top of the object.
      if(!options.grip) {
        if(near)hoofTip(...near.hand,15,near.angle);
        if(far&&!options.gripRight&&p<.3)alpha(1-between(p,0,.3),()=>hoofTip(...far.hand,15,far.angle));
      }
      if(hands)hands(near?.hand,far?.hand);
    });
  }
  function sidePig(x, y, options = {}) {
    const { size = 1, tilt = 0, squash = 1, widen = 1, face = 1, mood = 'smile',
      hand, rearHand, feet = 0, legs, headTilt = 0, slot = -34 } = options;
    at(x, y, tilt, size * widen * face, size * squash, () => {
      path('M-65 10 Q-89 19 -86 5 Q-82 -2 -77 4 Q-73 11 -82 10', null, ink, 3);
      const hips=options.hips||[-49,-24,30];
      // The two distant legs are shaded and pass behind the near hip.
      for(const index of [1,2,0]){
        const hip=hips[index];
        if(hip===undefined)continue;
        const [dx,dy]=legs?.[index]??[feet*.34,-Math.max(0,feet*Math.sign(hip))];
        leg([hip,23],[hip+dx,44+dy],index===2?-7:9,14,index!==0);
      }
      if(rearHand)leg([25,25],rearHand,-8,14,true);
      const arm=hand&&fitArm([hand.fromX,hand.fromY],[hand.x,hand.y],[hand.bend,7]);
      if(arm)outlineArm(arm,15);
      path('M-70 9 C-73 -21 -53 -35 -24 -37 C10 -40 41 -22 43 4 C46 31 18 42 -16 41 C-50 41 -67 29 -70 9Z', shade, ink, 3.2);
      if(arm)fillArm(arm,15);
      path('M-51 -22 Q-40 -29 -30 -28', null, lightPink, 3.5);
      path(`M${slot-15} -31 Q${slot-2} -40 ${slot+13} -35`,null,ink,6.5);
      path(`M${slot-13} -33 Q${slot-2} -38 ${slot+10} -36`,null,'#a45362',1.8);
      path('M-2 10 Q5 25 19 30 Q10 45 -18 49 Q-6 34 -2 10Z', scarf, ink, 2.5);
      path('M-10 19 Q-33 22 -35 35 Q-20 36 -9 28 Q-25 41 -20 48 Q-7 43 -1 27Z', scarf, ink, 2.1);
      if(arm){
        forearm(arm,15);
        const [hx,hy]=arm.hand;
        hoofTip(hx,hy,14,Math.atan2(hand.fromX-hx,Math.max(10,hy-hand.fromY)));
      }
      at(31,-6,headTilt,1,1,() => {
        path('M-20 -25 Q-37 -49 -19 -55 Q-2 -60 8 -39 M20 -36 Q30 -59 44 -51 Q54 -43 47 -23', shade, ink, 2.9);
        path('M-21 -37 Q-27 -49 -19 -49 L-7 -42Z M30 -38 Q40 -50 44 -45 L43 -35Z', hoof);
        path('M-30 -11 C-33 -32 -13 -43 11 -42 C34 -41 51 -30 53 -11 L64 -7 Q72 -3 69 8 Q65 16 53 17 C46 32 28 39 7 37 C-18 36 -31 18 -30 -11Z', pink, ink, 3.1);
        path('M-18 -29 l7 -5', null, lightPink, 3.2);
        oval(26, 12, 10, 5.4, rose);
        path('M22 11 l-2 4 M28 10 l-2 4', null, hoof, 1.4);
        oval(61, 4, 6.5, 9.2, rose, ink, 1.6);
        oval(63, 3, 1.4, 2.8, '#9b475a');
        const worried = mood === 'sad' || mood === 'surprised';
        path(worried ? 'M26 -16 Q31 -21 37 -20' : 'M25 -19 Q31 -24 38 -20', null, ink, 2.1);
        const lid=Number(options.blink||0);
        if(lid)alpha(lid,()=>path('M27 -8 Q33 -14 39 -8',null,ink,2.8));
        if(lid<1){
          const gx=options.look || 0, gy=Math.max(-1.5,options.lookY || 0);
          oval(33+gx, -10+gy, worried ? 4.8 : 3.9, 5.8*(1-lid), eye);
          oval(34+gx, -12+gy+2*lid, 1.2, 1.8*(1-lid), white);
        }
        if (mood === 'happy') {
          path('M31 20 Q42 25 52 16 Q47 32 37 29Z', ink, ink, 1.7);
          path('M37 28 Q41 24 46 25 L43 29Z', hoof);
        } else path(worried ? 'M32 24 Q40 17 47 22' : 'M32 22 Q40 28 48 20', null, ink, 2.1);
      });
    });
  }
  function coinBurst(x, y, t, amount = 7, radius = 93) {
    if (t <= 0 || t >= 1) return;
    for (let i = 0; i < amount; i++) {
      const angle = -.18 - i * (2.83 / (amount - 1));
      const distance = radius * (.33 + easeOut(t) * (.61 + (i % 3) * .1));
      const positionX = x + Math.cos(angle) * distance;
      const positionY = y + Math.sin(angle) * distance + 51 * t * t;
      alpha(1 - step(t,.68,1), () => art('coin', positionX, positionY, 13 + i % 3 * 3, t * (i % 2 ? -4 : 4), .54 + .46 * Math.abs(Math.cos(i + t * 6))));
    }
  }
  // Keep the same four limbs and head throughout a turn, even at the
  // exact profile pose. The far foreleg sweeps under the jaw and clears
  // the cheek before it rises. The near one opens a little earlier.
  function pivotPig(x,y,size,q,tilt,side,pose) {
    const pair=(start,end)=>start.map((n,i)=>mix(n,end[i],q));
    const sweep=arc(q);
    const left=pair(side.left,pose.left),right=pair(side.right,pose.right);
    left[0]-=9*sweep;
    right[0]+=12*sweep;
    right[1]+=23*sweep;
    const feet=side.feet.map((foot,i)=>pair(foot,pose.feet[i]));
    feet[0][0]-=13*sweep;
    feet[1][1]+=9*sweep;
    frontPig(x,y,{...pose,size,tilt,profile:1-q,feet,left,right,
      blink:Math.max(Number(pose.blink),sweep),
      headTilt:mix(side.headTilt,pose.headTilt,q)});
  }
  function deposit(t) {
    const s=repeat(t)*3.72;
    const wind=arc(step(s,.13,.58)), flip=step(s,.58,1.076), drop=step(s,1.076,1.20);
    const receive=arc(step(s,1.12,1.36)), prep=between(s,.405,.58)*(1-between(s,.6,.94));
    const body=between(s,1.342,1.65)*(1-between(s,2.975,3.278));
    const beats=[[1.33,1.67,194,211],[1.77,2.06,211,173],[2.18,2.51,173,212],[2.63,2.91,212,185],[3.0,3.29,185,194]];
    let x=194,air=0,swing=0,press=0,bob=0;
    for(const [i,[a,b,x0,x1]] of beats.entries()) {
      const u=step(s,a,b), sign=i%2===0?1:-1;
      x+=(x1-x0)*smooth(u);
      air+=gravity*(b-a)**2*u*(1-u)/2;
      swing+=sign*arc(u);
      bob+=arc(u);
      press+=arc(step(s,b,b+.108));
    }
    const tilt=.055*wind-.076*prep+.17*swing+.035*press;
    const size=1.07-.12*body, squash=1-.10*wind-.14*receive-.13*press;
    const y=209-(50+49*body)*size*squash-.78*air;
    shadow(x-6,209,79-29*body-air*.52,7);
    const fetch=between(s,3.30,3.68),ready=1-between(s,.58,.86)+fetch;
    const watch=arc(step(s,.32,1.30)),wave=Math.sin((s-1.40)*tau/.85);
    const hx=-7-(21+9*wind+10*prep)*ready,hy=31-(22-10*wind+26*prep)*ready;
    const side={headTilt:-.27*watch+.15*receive-.08*wind,
      left:[hx,hy],right:[34+13*bob,44-9*bob],
      feet:[[-49-18*bob,44-12*bob],[-23-6*bob,44-5*bob]]};
    pivotPig(x,y,size,body,tilt,side,{
      squash,happy:moodAt(s,'smile',[1.13,1.34,'happy'],[3.29,3.45,'smile']),
      glance:-4*watch,headTilt:-.28*swing+.054*wave,
      blink:Math.max(between(receive,.42,1),between(press,.46,1),arc(step(s,2.26,2.48))**2),
      left:[-64-7*bob,44+15*wave-8*bob],right:[64+7*bob,44-15*wave-8*bob],
      elbows:[-13+5*wave,13+5*wave],knees:[-10,10],
      feet:[[-24-27*Math.max(0,-swing),91-20*Math.max(0,-swing)-3*bob],
            [24+27*Math.max(0,swing),91-20*Math.max(0,swing)-3*bob]],
      hands:()=>{
        if(s<1.2||s>3.30) {
          const cx=s<.58||s>3.30?hx:mix(-38,-32,flip);
          const cy=s<.58||s>3.30?hy-14:s<1.076?ballisticY(-31,-53,s-.58,.496):-53+39*drop;
          ctx.save();
          if(s>1.076&&s<1.20) {
            ctx.beginPath();ctx.rect(-100,-180,200,145);ctx.clip();
          }
          art('coin',cx,cy,s>3.30?35*between(s,3.30,3.49):35,flip*tau*2-.12,.28+.72*Math.abs(Math.cos(flip*tau)),1);
          ctx.restore();
          hoofTip(hx,hy,15,armPose(-1,side.left,-13+5*wave,1).angle);
        }
        if(s>1.054&&s<1.33) {
          const pop=arc(step(s,1.054,1.33));
          spark(-34,-40,14*pop,white);spark(-52,-51,7*pop,gold);
          spark(-13,-59,8*pop,gold);
        }
      }});
    // A pair of musical notes rises on alternating steps.
    for(let i=0;i<4;i++) {
      const p=step(s,1.31+i*.389,2.01+i*.389),sign=i%2?1:-1;
      if(p>0&&p<1) at(199+sign*(89+32*p),125-77*p,-.24+sign*.24*arc(p),arc(p),arc(p),()=>{
        path('M-2 6 V-13 L12 -16 V1',null,scarfShade,3.4);
        path('M-2 -9 L12 -12',null,scarfShade,2);
        oval(-6,6,6,4,scarfShade);oval(8,2,6,4,scarfShade);
      });
    }
    twinkles(t,[[121,80,10,.11,gold],[290,81,13,.31,gold],[95,128,9,.42,gold],[263,172,9,.54,gold]]);
  }

  const rainPlacement = [
    [50,.77,33,-.34], [108,.54,47,.23], [165,.26,41,-.18], [215,.52,43,.43], [279,.15,51,-.20],
    [341,.87,43,.30], [73,.34,40,.32], [129,.88,43,-.29], [181,.66,48,.16], [243,.08,44,-.26],
    [308,.70,48,.23], [362,.48,31,-.38],
  ];
  function rainBill(t, descriptor) {
    const [x,offset,width,angle]=descriptor;
    const fall=repeat(t+offset);
    const flutter=Math.sin(fall*tau*1.3+x);
    art('bill',x+17*flutter,-35+297*fall,width,angle+flutter*.45,1,.60+.4*Math.abs(Math.cos(fall*tau*1.9+x)));
  }
  // A lifted arm sweeps wide of the cheek mid-gesture. Start the hoof a
  // fraction of a beat behind the weight shift at the hips.
  function waveHand(side,phase,reach=41) {
    const angle=-.08+.63*phase;
    return [side*(shoulderX+reach*Math.cos(angle)),shoulderY+reach*Math.sin(angle)];
  }

  function billRain(t) {
    const phase=repeat(t)*tau;
    const sway=Math.sin(phase*2), catchBill=Math.max(0,Math.sin(phase*2.0+.3))**2;
    shadow(200,218,84);
    rainPlacement.filter(([x])=>x>127&&x<278).forEach(item=>rainBill(t,item));
    frontPig(201+12*sway,120-7*sway*sway,{size:.89,tilt:.11*sway,happy:'happy',
      glance:sway*4,headTilt:-.16*catchBill,blink:arc(step(t,.47,.52))**2,
      left:waveHand(-1,-.47-.43*Math.sin(2*phase-.21)-.32*catchBill,44),
      right:waveHand(1,-.53+.59*Math.sin(2*phase-.32),43),kick:sway*18});
    rainPlacement.filter(([x])=>x<=127||x>=278).forEach(item=>rainBill(t,item));
    art('bills',201,208,211,-.03,1,.43);
    twinkles(t,[[82,71,8,.12],[286,61,9,.42],[327,150,6,.61]]);
  }

  const bathCash = [
    [77,89,67,-.61],[101,79,70,-.90],[130,70,63,.41],[155,70,77,-.25],[183,74,61,1.01],
    [214,70,82,-.46],[247,65,67,.76],[272,70,76,.25],[301,83,69,-.43],[330,93,64,.52],
    [65,116,69,1.01],[89,114,76,-.43],[118,104,72,.42],[139,99,70,-.84],[167,102,82,.22],
    [194,97,68,-.58],[222,102,80,.56],[252,97,85,-.22],[284,107,65,.83],[319,108,69,-.68],
    [68,135,56,.34],[102,134,85,.34],[134,126,85,-.60],[163,130,76,.78],[193,126,90,-.27],
    [225,127,65,.90],[253,129,86,-.42],[286,132,74,.42],[321,127,78,.07],
    [85,151,69,-.86],[121,154,82,.08],[154,150,81,-.27],[190,154,81,.39],[224,153,83,-.54],
    [261,158,80,.28],[297,153,68,-.64],[322,146,63,.26],
  ];
  function layeredBill(x,y,width,angle,depth,flatten=.85) {
    at(x,y,angle,1,1,()=>{
      const h=width*.431*flatten;
      if(depth>0) {
        alpha(.38,()=>box(-width*.49+2,-h*.48+depth+2,width*.96,h,2,'#335845'));
        for(let offset=depth;offset>0;offset-=2.0) {
          box(-width*.475,-h*.45+offset,width*.95,h*.93,1.6,offset%4<2?'#94b47b':'#537e55','#3f6651',.72);
        }
      }
      art('bill',0,0,width,0,1,flatten);
    });
  }
  // Bend each note around its short axis. Sixteen strips sample the same
  // bill, with a travelling curl that changes direction as the paper falls.
  function tossedNote(cx,cy,width,angle,flatten,f,seed) {
    const paperImage=assets.bill;
    const naturalWidth=paperImage.naturalWidth, naturalHeight=paperImage.naturalHeight;
    const height=width*naturalHeight/naturalWidth*flatten;
    const amplitude=arc(f)*(2.2+1.1*Math.sin(f*tau*2+seed));
    const curve=u=>amplitude*Math.sin(u*4.4-f*tau*1.7+seed);
    at(cx,cy,angle,1,1,()=>{
      for(let i=0;i<16;i++){
        const u=i/16,v=(i+1)/16;
        const a=curve(u),b=curve(v);
        ctx.save();
        ctx.translate(width*(u-.5),a);
        ctx.transform(1,(b-a)*16/width,0,1,0,0);
        ctx.drawImage(paperImage,naturalWidth*u,0,naturalWidth/16,naturalHeight,0,-height/2,width/16+.36,height);
        ctx.restore();
      }
    });
  }
  // Project a swimmer onto the inclined plane of the tub. The two hooves
  // are half a cycle apart. Height moves toward the camera as well as up.
  function bathPose(time) {
    const a=tau*repeat(time),sweep=a*4, travel=Math.sin(a);
    const drive=a-.032*Math.sin(2*sweep-.7);
    const x=200-82*Math.cos(drive),y=114-5*travel+2.4*Math.sin(2*sweep+.6);
    const hx=.952*Math.tanh(2.65*travel),hy=-Math.sqrt(1-hx*hx);
    const bank=.17*Math.cos(sweep-.75);
    const project=(forward,side,height=0)=>[
      x+forward*hx-side*hy,
      y+.67*(forward*hy+side*hx)-height*.81+side*bank*.45
    ];
    const [bellyX,bellyY]=project(-15,0,3);
    const bodyAngle=Math.atan2(hx,-.67*hy);
    const arms=[-1,1].map(sign=>{
      const p=repeat(time*4+(sign>0?.5:0)), u=step(p,0,.54);
      const air=arc(u)**2,reach=p<=.54?-Math.cos(Math.PI*u):Math.cos(Math.PI*step(p,.54,1));
      const pull=arc(step(p,.54,1));
      const near=between(sign*hx,0,.80);
      // The near shoulder rolls forward. Its recovery arc is foreshortened
      // toward the viewer, while the far arm clears the back of his ear.
      const roll=near*between(p,.18,.42)*(1-between(p,.54,.84));
      // Attach to the rotated chest, including the overhead view on a turn.
      const across=sign*14,forward=7+3*roll;
      const shoulder=[bellyX+across*Math.cos(bodyAngle)+forward*Math.sin(bodyAngle),
        bellyY+across*Math.sin(bodyAngle)-forward*Math.cos(bodyAngle)];
      const control=project(3+26*reach+6*roll,sign*(34+13*air+9*pull+12*roll),5+(23-25*near)*air-8*pull);
      const fan=arc(step(p,.015,.29))**2,entry=arc(step(p,.29,.55))**2;
      const target=project(5+41*reach+15*roll-9*fan*near,sign*(37+15*air+14*pull+12*roll),
        1+(45-35*near)*air+near*(26*fan+10*entry)-13*pull);
      const bend=control.map((v,i)=>v-(shoulder[i]+target[i])/2);
      const {elbow,hand:tip}=fitArm(shoulder,target,bend);
      return {sign,p,air,shoulder,elbow,tip,near:sign*hx};
    });
    return {x,y,sweep,hx,hy,bank,project,arms,bellyX,bellyY,bodyAngle};
  }
  function cashBath(t) {
    t=repeat(t+.25);
    const {x,y,sweep,hx,hy,bank,project,arms,bellyX,bellyY,bodyAngle}=bathPose(t);
    // Rolled porcelain rim, cast feet and the high brass gooseneck.
    shadow(200,219,151,7);
    for(const sign of [-1,1])at(200+sign*110,197,0,sign,1,()=>{
      path('M-12 0 Q-7 13 3 19 Q16 27 23 16 Q24 10 18 9 L18 -6Z',gold,goldDeep,2.4);
      path('M2 11 q4 7 12 5',null,goldLight,3.5);
    });
    const shell=ctx.createLinearGradient(0,139,0,212);
    shell.addColorStop(0,'#7fb0b1');shell.addColorStop(.57,'#b6dcd6');shell.addColorStop(1,'#e0f4eb');
    path('M20 114 Q21 180 72 198 C124 219 280 219 332 196 Q374 181 380 114Z',shell,slate,3);
    path('M37 151 C81 198 325 198 363 152 Q327 203 198 201 Q83 201 37 151', '#8bbdbb');
    path('M58 180 Q85 196 134 199 M285 196 Q314 191 327 183',null,white,3);
    oval(200,115,181,74,'#f3fcf6',slate,3.1);
    oval(200,113,171,64,'#739e86',slate,2);
    const faucet='M55 99 V46 C55 12 100 12 100 44 V49';
    path(faucet,null,ink,14);path(faucet,null,gold,10);
    path('M52 73 V46 C52 28 65 21 76 21',null,goldLight,3);
    box(89,43,22,10,4,gold,goldDeep,2.4);
    path('M44 59 h22 M55 54 v11',null,goldDeep,7);
    path('M44 59 h22 M55 54 v11',null,goldLight,3.7);
    for(const [j,sign] of [-1,1].entries()) {
      const p=repeat(t*4+j*.5);
      alpha(1-step(p,.75,1),()=>oval(100+sign*p*10,56+23*p*p,3+p*2,4+p*2,'#e6fcf4',slate,1));
    }
    ctx.save();
    ctx.beginPath();ctx.ellipse(200,113,170.6,63.8,0,0,tau);ctx.clip();
    for(const [i,[bx,by,w,r]] of bathCash.entries()) {
      const f=Math.max(0,1-Math.abs(bx-x)/106);
      const push=Math.sin(sweep*2+i*.33)*f;
      layeredBill(bx+5*push,by+2*push,w,r+.12*push,i%3?2:4,.87);
    }
    ctx.restore();
    // Fan the back row out over the lip. Closer notes lift with the wake.
    const fringe=[[62,107,53,-1.02],[99,83,64,-.47],[124,65,56,.24],[158,59,74,-.28],
      [193,60,55,.97],[221,58,62,-.35],[260,65,76,.29],[304,75,61,.78],[337,102,56,-.42]];
    for(const [i,[bx,by,w,r]] of fringe.entries()){
      const p=Math.cos(sweep-i*.65)*Math.max(0,1-Math.abs(bx-x)/92);
      layeredBill(bx+4*p,by-4*p,w,r+.14*p,3,.86);
    }
    const turn=Math.atan2(hx,-hy);
    const [faceX,faceY]=project(43,0,22);
    const distanceFromBelly=(u,v)=>Math.hypot(u-bellyX,(v-bellyY)*1.35);
    function strokeArm({p,air,shoulder,elbow,tip,near}) {
      // Submerge the wrist first. Split the curve at the surface so the
      // visible upper arm keeps its shape while the hoof goes under.
      const part=1-between(p,.505,.625)+between(p,.89,1);
      if(!part)return;
      const split=(a,b)=>a.map((v,i)=>mix(v,b[i],part));
      const control=split(shoulder,elbow);
      const end=split(control,split(elbow,tip));
      const far=near<=0;
      const rise=between(part,.72,1);
      if(far)limb(shoulder,control,end,12.8+air,true);
      else forearm({root:shoulder,elbow:control,hand:end},12.8+air,between(part,0,.33),.16);
      if(rise>0){
        const angle=Math.atan2(shoulder[0]-tip[0],tip[1]-shoulder[1]);
        hoofTip(...end,(13+2*air)*rise,angle,far);
      }
    }
    // Far arm is behind the head. The near arm crosses the scarf as it rises.
    const foreground=arm=>arm.near>0;
    alpha(.24,()=>at(x,y+5,bodyAngle,1,1,()=>oval(0,9,36,75,greenInk)));
    arms.filter(a=>!foreground(a)).forEach(strokeArm);
    at(bellyX,bellyY,bodyAngle,1+.08*(1-Math.abs(hx)),.84+.12*Math.abs(hx),()=>{
      oval(0,0,31,44,shade,ink,2.4);
      oval(-bank*25,5,23,28,'#ffc4ca');
      path('M-5 14 Q-1 18 3 14',null,hoof,1.8);
      path('M-28 -24 Q0 -12 28 -24 Q26 -9 3 -4 Q-18 -8 -28 -24Z',scarf,ink,2.1);
      path('M-12 -16 Q0 -10 15 -16',null,scarfShade,2.6);
    });
    // Alternating flutter kick. Notes obscure the ankle as it sinks.
    for(const sign of [-1,1]) {
      const kick=sign*Math.sin(3*sweep-.87),lift=Math.max(0,kick)**2;
      const [kx,ky]=project(-39,sign*14,1);
      const [fx,fy]=project(-67+6*lift,sign*(17+5*lift),5+13*kick);
      const knee=project(-53+5*lift,sign*19,6+9*sign*Math.sin(3*sweep-.42));
      limb([kx,ky],knee,[fx,fy],13.7);
      hoofTip(fx,fy,14+1.4*lift,bodyAngle+.25*sign);
      if(lift>.25)alpha((lift-.25)*.9,()=>at(fx,fy,bodyAngle,1,1,()=>{
        path('M-10 5 l-5 5 M1 11 l1 6 M10 6 l5 4',null,white,1.9);
      }));
    }
    // A folded edge follows each wrist up from the money and drops back
    // into the same part of the stack once the hand has passed.
    for(const arm of arms){
      const {sign,p}=arm;
      const [rx,ry]=project(-35,sign*35,0);
      const [qx,qy]=project(43,sign*39,-1);
      const shove=arc(step(p,.43,.68)),scoop=arc(step(p,0,.22));
      if(scoop>.01)alpha(scoop,()=>layeredBill(rx+sign*10*scoop,ry+6-7*scoop,42,sign*(.31+.36*scoop),1,.84));
      if(shove>.01)alpha(shove,()=>layeredBill(qx+hx*11*shove,qy+6-11*shove,47,-sign*(.45+.37*shove),2,.77));
    }
    ctx.save();ctx.beginPath();ctx.ellipse(200,115,180,74,0,0,tau);ctx.clip();
    for(const [i,[bx,by,w,r]] of [[55,124,50,.55],[91,141,62,-.24],[125,149,61,.55],[157,155,56,-.84],
        [190,158,69,.25],[230,161,65,-.36],[259,154,67,.42],[290,149,66,-.78],[323,136,56,.22],[351,125,46,-.55]].entries()){
      const proximity=Math.max(0,1-distanceFromBelly(bx,by)/104);
      const wave=Math.sin(sweep*2+i*.86)*proximity;
      layeredBill(bx+7*wave,by+5*wave+proximity*8,w,r+.24*wave,2,.85);
    }
    ctx.restore();

    // Each spray begins at a sampled hoof position. Once released, the
    // bills travel independently of the swimmer and settle back into the tub.
    for(const [j,arm] of arms.entries()){
      for(let i=0;i<3;i++){
        const release=.112+.014*i;
        const age=repeat(arm.p-release),flight=.38+.048*i;
        if(age>flight&&arm.p>release)continue;
        const carried=arm.p<release;
        const pose=carried?null:bathPose(t-age/4);
        const hand=carried?arm:pose.arms[j];
        const sign=arm.sign;
        const [px,py]=hand.tip;
        const bx=px+sign*(i-1)*8,by=py-6-3*i;
        const f=carried?0:age/flight;

        const origin=pose||{hx,hy};
        const outward=-origin.hx*.94-origin.hy*.78*sign;
        const endX=Math.max(53,Math.min(345,bx+outward*50+(i-1)*43));
        const endY=113+17*sign+10*Math.sin(i*1.4);
        const cx=mix(bx,endX,easeOut(f))+(i-1)*9*arc(f)+Math.sin(f*tau)*6*sign;
        const apex=[34,29,38][i];
        const cy=(1-f)**2*by+2*(1-f)*f*(2*apex-.5*(by+endY))+f*f*endY;
        const angle=sign*(-.52+.48*i+f*([1.41,-2.5,3.95][i])+.56*Math.sin(tau*f));
        const width=43+4*i,shadeY=.3+.66*Math.abs(Math.cos(f*tau*1.08+i*.42));
        const visibility=between(arm.p,.012,.066)*(1-between(f,.83,1));
        alpha(visibility,()=>tossedNote(cx,cy,width,angle,shadeY,f,i));
      }
    }
    at(faceX,faceY,.76*turn-.09*Math.sin(sweep),.69,.65,()=>head('happy',2*hx,between(Math.sin(sweep+.8),.36,.74)));
    arms.filter(foreground).forEach(strokeArm);
    // Scatter the bills at the hand entry point. These stay in tub space
    // while the swimmer moves on, then disappear below the surface.
    for(const [j,arm] of arms.entries()){
      const dt=arm.p-.478;
      if(dt<0||dt>.216)continue;
      const old=bathPose(t-dt/4),[ax,ay]=old.arms[j].tip;
      const u=dt/.216,hit=arc(u);
      const direction=old.hx*.77-old.hy*arm.sign*.65;
      const clear=between(Math.hypot(ax-faceX,ay-faceY),35,57);
      alpha(clear*Math.min(1,hit*1.8),()=> {
        const wx=ax+direction*22*u,wy=ay+9*u-14*hit;
        layeredBill(wx,wy,36,.5*arm.sign+direction*u,1,.55+.35*hit);
        at(wx,wy-5,arm.sign*.19,hit,hit,()=>{
          path('M-13 -6 l-6 -7 M-1 -8 l1 -10 M9 -6 l6 -7',null,white,2.25);
        });
      });
    }
    // Near lip occludes the lower ends of notes and limbs.
    path('M19 115 C19 156 100 190 200 190 C300 190 381 156 381 115 Q379 149 356 169 C295 216 105 216 44 169 Q23 148 19 115Z',shell);
    path('M19 115 C19 156 100 190 200 190 C300 190 381 156 381 115',null,slate,13);
    path('M19 115 C19 156 100 190 200 190 C300 190 381 156 381 115',null,'#ecfcf6',8.6);
    path('M42 148 C68 171 143 184 197 184 M268 179 Q320 172 341 159',null,white,2);
    for(const [i,[bx,by,r]] of [[40,94,5],[56,83,8],[70,93,4],[333,62,6],[347,73,9],[358,60,4]].entries()){
      const up=repeat(t*2+i*.37);
      alpha(arc(up),()=>{
        oval(bx+5*Math.sin(up*tau),by-40*up,r,r,'#e8f9f1',slate,1.3);
        oval(bx+5*Math.sin(up*tau)-r*.26,by-40*up-r*.28,r*.27,r*.22,white);
      });
    }
    twinkles(t,[[107,33,7,.08,white],[286,39,9,.48,gold],[350,91,7,.31,white]]);
  }

  function thinkingChart(t) {
    const probe=keyed(t,[[0,0],[.12,0],[.57,1],[.73,1],[.96,0],[1,0]]);
    const glance=arc(step(t,.08,.91));
    const chin=arc(step(t,.05,.54)),point=arc(step(t,.49,.92));
    shadow(177,209,146);
    at(266,113,-.025,1,1,() => {
      box(-93,-72,186,137,14,paper,slate,3);
      path('M-86 -53 H86',null,slate,2);
      for (const x of [-74,-63,-52]) oval(x,-62,2.35,2.35,x===-74?rose:gold);
      label('SPENDING',31,-61,9,slate);
    });
    for (const y of [74,97,120,143]) alpha(.24, () => path(`M190 ${y} H333`,null,slate,1.6));
    path('M190 68 V144 H336',null,slate,2.2);
    path('M190 132 C202 131 206 116 216 115 S231 122 241 112 S253 84 265 89 S281 104 290 89 S307 64 319 71 Q327 73 334 61',null,scarf,4);
    path('M190 139 C209 136 229 136 238 128 S256 116 269 123 S285 117 296 113 S319 109 333 99',null,'#af7e93',2.35);
    const dotX=190+144*probe;
    const dotY=keyed(probe,[[0,132],[.18,115],[.28,117],[.35,112],[.47,88],[.52,89],[.63,95],[.69,89],[.83,68],[.90,71],[.94,71],[1,61]]);
    alpha(.32,()=>path(`M${dotX} ${dotY} V144`,null,slate,1.3));
    oval(dotX,dotY,5.2,5.2,scarf,paper,2);
    const tilt=.10-.17*glance;
    const feet=[-21,21].map(dx=>localFoot(dx,76,tilt,.84));
    frontPig(118,126,{size:.84,crossBody:true,feet,tilt,happy:'think',glance:1+4*glance,
      headTilt:-.16*chin+.12*point,blink:arc(step(t,.714,.768))**2,
      right:[mix(48,26,chin)+22*point,51-(8+headLift)*chin-16*point],left:[-44-6*point,49-11*chin],elbows:[-9,21-18*point]});
    alpha(arc(step(t,.54,.97)),()=>label('?',57,52-5*between(t,.54,.76),23,scarf));
  }
  function portraitBill(t) {
    const phase=repeat(t)*tau;
    const noteWidth=304+8*Math.sin(phase);
    const noteX=201+8*Math.sin(phase),noteY=116-12*Math.sin(phase);
    const rotate=-.055+.18*Math.sin(phase);
    const turnWidth=.74+.26*Math.cos(phase);
    shadow(200,178,112,9);
    at(noteX,noteY,rotate,turnWidth,1,() => {
      art('bill',0,0,noteWidth);
      const wave=arc(step(t,.57,.94));
      if (wave>0) {
        at(0,1,0,noteWidth/312,noteWidth/312,() => {
          ctx.save();
          ctx.clip(new Path2D('M-32 0 A32 32 0 1 1 32 0 A32 32 0 1 1 -32 0Z'));
          alpha(Math.min(1,wave*3),()=>{
            oval(0,0,32,32,paleGreen);
            for(let stripe=-24;stripe<30;stripe+=6) path(`M-32 ${stripe} h64`,null,green,.8);
            const hello=Math.sin(step(t,.60,.89)*tau*2)*wave;
            const angle=.24+.35*hello,ex=17+3*wave,ey=18-4*wave;
            const hx=ex+17*Math.sin(angle),hy=ey-17*Math.cos(angle);
            const arm=`M8 22 Q${ex} ${ey+3} ${hx} ${hy}`;
            path(arm,null,greenInk,6.2);
            path(arm,null,green,4);
            at(hx,hy,angle,1,1,()=>oval(0,0,4.4,3.5,green,greenInk,1.15));
            at(-2-wave,-3,-.15*wave,1,1,()=>{
              path('M-16 -5 Q-28 -13 -23 -23 Q-18 -27 -10 -17 M9 -17 Q20 -32 24 -24 Q28 -16 19 -7',green,greenInk,1.6);
              oval(0,18,18.5,15,green,greenInk,1.5);
              oval(0,25,10,6,paleGreen);
              path('M-2 26 Q0 28 2 26',null,greenInk,1);
              path('M-22 -3 C-23 -19 -10 -20 0 -20 C13 -20 24 -12 24 -1 C24 11 14 17 0 17 C-13 17 -22 10 -22 -3Z',paleGreen,greenInk,1.7);
              path('M-8 -17 Q-2 -19 5 -18',null,greenInk,1.7);
              oval(-9,-4,2.0,2.6,greenInk);
              if(wave>.70) path('M7 -4 q2 2 4 -1',null,greenInk,1.45);
              else oval(9,-4,2.0,2.6,greenInk);
              oval(0,3,7.3,4.8,green,greenInk,1.15);
              oval(-2.6,3,.8,1.4,greenInk); oval(2.6,3,.8,1.4,greenInk);
              path('M-6 10 Q-1 14 6 10 M-13 14 Q0 18 13 14 Q10 20 0 23 Q-9 20 -13 14Z','#648752',greenInk,1.25);
            });
          });
          ctx.restore();
        });
      }
    });
    twinkles(t,[[51,73,12,.54],[358,147,11,.57],[301,39,7,.43]]);
  }
  // One metre spans 250 design units. Use seconds so the flight time is
  // independent of the anticipation and recovery beats of each scene.
  const gravity = 9.81 * 250;
  function ballisticY(from, to, seconds, duration) {
    const velocity = (to - from) / duration - gravity * duration / 2;
    return from + seconds * (velocity + gravity * seconds / 2);
  }

  function coinFlip(t) {
    const seconds = t * pennysworthMoments['coin-flip'].duration / 1000;
    const launch = .41, flight = .57, catchAt = launch + flight;
    const elapsed = Math.min(flight, Math.max(0, seconds - launch));
    const up = arc(elapsed / flight);
    const flick = arc(step(seconds, .29, .52));
    const dip = arc(step(seconds, catchAt, 1.19));
    const wristX = keyed(seconds, [[0,62],[.27,56],[launch,62],[.68,55],[catchAt,68],[1.22,67],[1.65,62]]);
    const wristY = keyed(seconds, [[0,36],[.28,51],[launch,31],[.68,44],[catchAt,31],[1.07,49],[1.35,30],[1.75,36]]);
    const size = .88, py = 121 + 5*dip;
    const inFlight = seconds > launch && seconds < catchAt;
    const spin = elapsed / flight * tau * 2;
    const coinX = 184 + size * (inFlight ? mix(62,68,elapsed/flight) : wristX);
    const coinY = inFlight ? ballisticY(130.28,130.28,elapsed,flight) : py + wristY*size - 18;
    shadow(185,208,66);
    frontPig(184,py,{size, happy:moodAt(seconds,'think',[catchAt,1.095,'happy'],[1.55,1.72,'think']),
      glance:4,headTilt:-.26*up+.13*dip,blink:arc(step(seconds,.987,1.099))**2,
      left:[-51-9*dip-8*up,54-20*up],right:[wristX,wristY],feet:[[-24-5*up,91-5*dip/size-6*up],[24,91-5*dip/size]],elbows:[-9,14-14*flick]});
    if(inFlight) {
      const speed = (elapsed - flight/2) * gravity;
      alpha(Math.abs(speed)/1100,()=>{
        for (const side of [-1,1]) {
          const streak = new Path2D();
          streak.moveTo(coinX+side*14,coinY);
          streak.lineTo(coinX+side*17,coinY-speed*.037);
          ctx.strokeStyle=goldDeep;
          ctx.lineWidth=2.1;
          ctx.stroke(streak);
        }
      });
    }
    art('coin',coinX,coinY,41,-.16+.26*up,1,.105+.895*Math.abs(Math.cos(spin)));
    twinkles(t,[[269,128,10,.49],[255,28,8,.19]]);
  }

  // The same ellipse defines both the face and the upper rim of the edge.
  function coinEdge(x,y) {
    at(x,y,0,1,1,()=>{
      const radius=160, depth=16, rise=26;
      const rim=ctx.createLinearGradient(-radius,0,radius,0);
      for (const [offset,tone] of [[0,'#ac622d'],[.16,'#edaa39'],[.26,'#ffe395'],[.53,'#dc882b'],[.78,'#f8bd50'],[1,'#9e5524']]) {
        rim.addColorStop(offset,tone);
      }
      const edge = new Path2D();
      edge.ellipse(0,0,radius,rise,0,Math.PI,0,true);
      edge.lineTo(radius,depth);
      edge.ellipse(0,depth,radius,rise,0,0,Math.PI);
      edge.closePath();
      ctx.fillStyle=rim;
      ctx.fill(edge);
      ctx.save();
      ctx.clip(edge);
      for(let i=1;i<53;i++){
        const a=i*Math.PI/53;
        const dx=radius*Math.cos(a),dy=rise*Math.sin(a);
        ctx.fillStyle='#a05b26';
        ctx.fillRect(dx,dy,1.9,depth);
        ctx.fillStyle='#ffde80';
        ctx.fillRect(dx+2,dy+1,1.25,depth-3);
      }
      ctx.restore();
      ctx.lineWidth=3;
      ctx.strokeStyle='#754120';
      ctx.stroke(edge);
      const face=ctx.createLinearGradient(0,-rise,0,rise);
      face.addColorStop(0,'#ffe699');
      face.addColorStop(.64,'#fac356');
      face.addColorStop(1,'#e7a039');
      oval(0,0,radius,rise,face,'#754120',3);
      oval(0,0,138,20,'#f9c961','#ae6326',2);
      oval(0,0,131,17.7,null,'#ffecad',2.1);
      at(0,0,-.01,2.7,.55,()=>{
        const mark='M12 -13 C6 -21 -12 -19 -13 -9 C-14 -1 -5 1 3 3 C13 5 16 10 12 15 C7 22 -8 21 -15 13 M0 -25 V25';
        path(mark,null,'#ffefaa',10);
        path(mark,null,'#754120',6.8);
        for(const sign of [-1,1]) spark(sign*32,0,6,goldDeep);
      });
      path('M-127 -11 Q-99 -19 -56 -21 M87 18 Q113 15 133 10',null,'#fff3c5',2.5);
    });
  }
  function giantCoin(t) {
    const seconds=t*pennysworthMoments['giant-coin'].duration/1000;
    const floor=208, start=-51, rest=floor-42;
    const impact=.42+Math.sqrt(2*(rest-start)/gravity);
    const fallTime=Math.min(impact-.42,Math.max(0,seconds-.42));
    const y=start+.5*gravity*fallTime*fallTime;
    const look=between(seconds,.12,.48);
    const squeeze=Math.max(0,Math.min(1,(floor-y-42)/(142+.9*headLift)));
    const after=seconds-impact;
    shadow(200,209,72+93*step(y,start,rest),9);
    if(after<0) {
      frontPig(200,floor-88*squeeze,{size:.9,squash:squeeze,
        happy:moodAt(seconds,'smile',[.226,.365,'surprised']),headTilt:-.12*look,glance:-2*look,
        left:[-49-18*look-10*arc(look),47-22*look],right:[51+17*look+9*arc(look),46-23*look],
        feet:[[-26-11*look,90],[26+11*look,91]],elbows:[-16,16]});
      if(y>3) alpha(.54,()=>at(200,y,0,1,1,()=>{
        path('M-146 -21 l0 -37 M-131 -24 v-22 M147 -20 v-43 M129 -27 v-17',null,goldDeep,2);
      }));
    }
    coinEdge(200,y);
    if(after>=0&&after<.32) {
      const p=after/.32;
      for(const sign of [-1,1]) {
        at(200+sign*130,198,0,sign,1,()=>{
          alpha(1-p,()=>{
            for(let i=0;i<4;i++){
              const dx=8+easeOut(p)*(21+9*i),dy=4-(19+i*6)*arc(p);
              oval(dx,dy,5+8*p,4+5*p,paper,'#d69659',1.3);
            }
          });
          if(p<.45) alpha(1-p/.45,()=>path('M14 -9 l13 -31 3 19 24 -12 -19 24 19 1 -32 6Z',goldLight,goldDeep,2));
        });
      }
    }
  }


  function paperPlane(x,y,width,angle) {
    at(x,y,angle,width/120,width/120,() => {
      path('M-59 -25 L59 -4 L-21 37 L-10 7Z',paleGreen,greenInk,2.7);
      path('M-59 -25 L-10 7 L59 -4 L-34 19Z',green,greenInk,2.5);
      path('M-34 19 L-21 37 L-17 12Z','#638551',greenInk,2);
      path('M-46 -18 L33 -6 M-12 20 l43 -18',null,'#72955b',1.5);
      label('$',-11,-6,17,greenInk,'Georgia');
    });
  }
  function foldingNote(x,y,angle,first,second,spine) {
    at(x,y,angle,1,1-.51*spine,()=>{
      const cornerOne=-22+39*first;
      const cornerTwo=22-39*second;
      const edge=`M-53 -22 H${52-28*first} L52 ${cornerOne} V${cornerTwo} L${52-28*second} 22 H-53Z`;
      ctx.save();
      ctx.clip(new Path2D(edge));
      art('bill',0,0,112);
      ctx.restore();
      path(edge,null,greenInk,1.55);
      if(first>.02) path(`M${52-28*first} -22 L52 ${cornerOne} L${52-38*first} ${cornerOne+6*first}Z`,paleGreen,greenInk,1.6);
      if(second>.02) path(`M52 ${cornerTwo} L${52-28*second} 22 L${52-39*second} ${cornerTwo-5*second}Z`,green,greenInk,1.6);
      if(spine>0) path('M-52 0 H50 M-38 5 L48 1',null,greenInk,1.65);
    });
  }
  function airplane(t) {
    const reach=between(t,.02,.12), pull=between(t,.12,.235);
    const first=between(t,.232,.285), second=between(t,.281,.34), fold=between(t,.336,.391);
    const windup=arc(step(t,.39,.516)), throwBeat=arc(step(t,.477,.635));
    const flight=step(t,.51,.963);
    const px=140-15*windup+18*throwBeat, py=123+6*reach*(1-pull)-13*throwBeat, size=.89;
    const pocketX=136;
    const paperX=keyed(t,[[0,pocketX],[.12,pocketX],[.235,160],[.34,167],[.39,178],[.45,166],[.51,218]]);
    const paperY=keyed(t,[[0,185],[.12,185],[.236,165],[.34,159],[.39,150],[.46,141],[.51,131]]);
    const angle=keyed(t,[[0,-.55],[.12,-.55],[.235,-.06],[.285,-.15],[.34,.12],[.39,-.11],[.455,-.30],[.51,-.72]]);
    const support=between(t,.13,.24)*(1-between(t,.35,.5));
    const left=[mix(104,paperX-38+9*second,support),mix(164,paperY+7,support)];
    const right=[mix(180,pocketX,reach),mix(165,183,reach)];
    if(t>=.12) {
      const grasp=between(t,.39,.45);
      right[0]=mix(pocketX,paperX+mix(33-22*first-8*fold,-15,grasp),pull);
      right[1]=mix(183,paperY-10+14*first+5*fold,pull);
    }
    if(t>.51) {
      right[0]=keyed(t,[[.51,203],[.545,215],[.625,201],[.8,180]]);
      right[1]=keyed(t,[[.51,140],[.545,136],[.625,151],[.8,165]]);
    }
    shadow(141,211,73);
    frontPig(px,py,{size,pocket:true,crossBody:true,gripRight:t>.12&&t<.53,happy:moodAt(t,'think',[.457,.52,'happy'],[.895,.964,'think']),
      glance:4*between(t,.35,.55)*(1-between(t,.92,1)),headTilt:.14*reach*(1-fold)-.28*arc(flight),
      left:[(left[0]-px)/size,(left[1]-py)/size],right:[(right[0]-px)/size,(right[1]-py)/size],
      elbows:[-11+14*support,11+6*windup],feet:[[-25-15*throwBeat,91-11*windup],[24+9*windup,91-13*throwBeat]]});
    if(t>.12&&t<.39) {
      at(paperX,paperY,0,.12+.72*pull,.14+.70*pull,()=>foldingNote(0,0,angle,first,second,fold));
      if(support>.15)hoofTip(...left,13,-1.7);
    }
    if(t>=.39&&flight<1) {
      // An energetic launch transitions into a shallow glide with one bank.
      const forward=flight*(1.32-.32*flight);
      const x=paperX+231*forward;
      const climb=1-Math.exp(-6*flight);
      const y=paperY-99*climb+44*flight+6*Math.sin(flight*tau*1.55);
      const pitch=Math.atan2(-594*(1-climb)+44+58*Math.cos(flight*tau*1.55),231*(1.32-.64*flight));
      const bank=arc(step(flight,.075,.79));
      if(flight>0) {
        alpha(.56*arc(flight),()=>{
          ctx.save();
          ctx.setLineDash([4,7]);
          ctx.beginPath();
          for(let i=0;i<=36;i++) {
            const u=flight*i/36;
            ctx.lineTo(218+231*u*(1.32-.32*u),131-99*(1-Math.exp(-6*u))+44*u+6*Math.sin(u*tau*1.55));
          }
          ctx.strokeStyle='#508974';
          ctx.lineWidth=2;
          ctx.stroke();
          ctx.restore();
        });
      }
      const tilt=flight>0?pitch:angle;
      const spread=.44+.56*between(t,.39,.446);
      at(x,y,tilt,1,spread*(1-.55*bank),()=>paperPlane(0,0,99-24*flight,0));
    }
    if(t>.12&&t<.53)hoofTip(...right,13,-2.2);
    twinkles(t,[[223,74,7,.455],[268,44,5,.54]]);
  }


  function surfboard() {
    const texture=assets.bill;
    path('M-112 -12 L73 -27 L111 9 L-76 28 L-81 21 L-112 -6Z','#4f7653',greenInk,2.5);
    path('M-112 -12 L73 -27 L111 9 L-76 22Z',paleGreen,greenInk,2.8);
    ctx.save();
    ctx.clip(new Path2D('M-112 -12 L73 -27 L111 9 L-76 22Z'));
    const strips=21;
    for(let i=0;i<strips;i++) {
      const f=i/strips, after=(i+1)/strips;
      const px=mix(-112,73,f), py=mix(-12,-27,f);
      const dx=mix(36,38,f), dy=mix(34,36,f);
      ctx.save();
      ctx.transform(mix(-112,73,after)-px,mix(-12,-27,after)-py,dx,dy,px,py);
      ctx.drawImage(texture,texture.width*f,1,texture.width/strips,texture.height-2,0,0,1.11,1);
      ctx.restore();
    }
    ctx.restore();
    path('M-112 -12 L73 -27 L111 9 L-76 22Z',null,greenInk,2.5);
    path('M-69 23 L103 11',null,'#82a16b',2);
  }
  function billSurf(t) {
    const phase=repeat(t)*tau;
    const sway=Math.sin(phase);
    const bank=Math.sin(phase+.55);
    const x=201+37*sway;
    const y=155+9*Math.sin(2*phase+.4);
    const angle=-.065+.195*bank;
    const water=ctx.createLinearGradient(0,126,0,221);
    water.addColorStop(0,'#bce5d3');
    water.addColorStop(.5,'#7fc7bc');
    water.addColorStop(1,'#4b9d99');

    // Passing ripples travel left while the camera tracks the rider.
    for(let layer=0;layer<2;layer++){
      for(let i=0;i<5;i++){
        const u=repeat(i/5-t*(layer+1)+layer*.08);
        alpha(.66*arc(u),()=>at(411-422*u,142+layer*23+9*Math.sin(u*tau*2),0,.8,1,()=>{
          path('M-24 0 q16 -6 42 -3 M26 -4 h9',null,'#61a89f',2.6);
        }));
      }
    }
    at(x,y,angle*.42,1,1,()=>{
      path('M-153 39 C-112 45 -92 4 -45 5 C22 5 69 -40 121 -13 Q141 -3 139 12 Q123 -3 106 6 Q92 16 110 27 Q127 35 159 26 C117 69 -99 67 -153 39Z',water,'#458e89',2.5);
      path('M-142 38 Q-103 28 -85 20 Q-41 0 5 11 Q38 20 70 6 Q28 49 -58 39Z','#95dac9');
      path('M-138 39 C-97 32 -90 5 -45 6 C17 7 69 -38 120 -12 Q133 -7 136 5 Q119 -5 104 6',null,'#f3fff3',5.2);
      path('M-110 42 Q-82 44 -52 35 M38 41 Q69 39 83 25 M124 1 Q103 -2 98 10',null,'#d5f6e8',2.7);
      for(let i=0;i<6;i++){
        const u=repeat(i/6-2*t);
        alpha(.83*arc(u),()=>at(-132+250*u,41+6*Math.sin(u*11+phase),-.14,1,1,()=>{
          path('M-14 0 q13 3 26 -1',null,'#cdf4e4',2);
        }));
      }
    });
    at(x,y,angle,1,1,()=>{
      surfboard();
      alpha(.25,()=>{oval(-31,5,12,3.5,greenInk);oval(29,0,12,3.5,greenInk);});
      const lean=14*Math.sin(phase-.43);
      const crouch=8*Math.pow(Math.sin(phase+.25),2);
      const height=72-crouch;
      const size=.78;
      const feet=[[(-31-lean)/size,(height-1)/size],[(29-lean)/size,(height-6)/size]];
      // The hoof line follows the long edge of the board in local space.
      const lift=10*Math.sin(phase-.55);
      frontPig(lean,-height,{size,happy:'happy',glance:3.2,headTilt:-angle*.62-.1*sway,
        blink:arc(step(t,.711,.755))**2,feet,knees:[-9-lean,12-lean],
        left:waveHand(-1,.06+lift*.033),right:waveHand(1,-.48-lift*.037),elbows:[-6+lift,7+lift]});
    });
    for(let i=0;i<14;i++){
      const u=repeat(t*4+i/14);
      const dx=x-78-(37+i%5*10)*u;
      const dy=y+20-77*angle-(14+6*(i%4))*4*u*(1-u)+21*u;
      alpha(arc(u),()=>oval(dx,dy,3.7-i%3,2.4+i%2,i%2?'#6bb9b0':'#f2fff5'));
    }
  }


  // A single peak. Edge-on stacks carry the silhouette, with loose coins
  // perched across the seams. Each dollar face has its own viewing angle.
  function coinStack(x,y,w,n,lean=0) {
    at(x,y,lean,1,1,()=>{
      const r=w*.48,h=w*.146,depth=w*.133;
      for(let i=0;i<n;i++) {
        const by=-i*depth,ox=Math.sin(4*i+x)*1.55;
        at(ox,by,0,1,1,()=>{
          oval(0,0,r,h,'#df8b37','#854521',1.2);
          path('M'+(-r)+' 0 v-'+depth+' h'+(2*r)+' v'+depth+' C'+r+' '+h*1.32+' '+(-r)+' '+h*1.32+' '+(-r)+' 0Z',gold,goldDeep,1.4);
          path('M'+(-r*.59)+' '+(-depth*.37)+' v'+(depth*.65)+' M'+(-r*.39)+' '+(-depth*.16)+' v'+(depth*.61),null,goldLight,1.9);
          path('M'+(r*.65)+' '+(-depth*.39)+' v'+(depth*.64)+' M'+(r*.83)+' '+(-depth*.65)+' v'+(depth*.60),null,'#c87930',1.6);
          if(i===n-1)art('coin',0,-depth,w*1.05,0,1,.39);
        });
      }
    });
  }
  function drawMountain() {
    shadow(138,216,134,8);
    path('M11 205 L41 165 69 132 91 110 107 78 133 57 166 77 184 119 215 149 233 179 260 204 Q214 221 124 216 Q28 217 11 205Z','#ca752d','#854521',2.3);
    const row=cs=>cs.forEach(([x,y,w,r,sy])=>art('coin',x,y,w,r,1,sy));
    coinStack(138,87,43,5);
    row([[110,89,45,-.74,.66],[155,87,49,.64,.78],[133,97,41,.13,.88]]);
    coinStack(99,133,40,5,-.04);coinStack(164,131,41,5,.07);
    row([[124,119,43,-.39,.82],[148,130,38,.4,.70],[185,129,51,.86,.69],
      [76,140,46,-.75,.79],[99,147,42,-.63,.58],[128,148,50,.26,.93]]);
    coinStack(64,173,36,5);coinStack(154,171,43,6,-.04);coinStack(202,175,38,5,.06);
    row([[89,168,48,-.48,.89],[119,171,46,.61,.68],[171,168,47,-.25,.89],[191,179,45,.39,.77],
      [224,173,45,.93,.52],[40,183,49,-.88,.72],[60,190,47,.25,.71],[103,187,42,-.26,.79],[148,187,48,-.21,.65]]);
    coinStack(82,207,44,4,-.04);coinStack(127,205,39,5,.04);coinStack(215,206,41,4);
    row([[29,200,43,-.25,.57],[53,204,40,-.57,.74],[91,209,45,.05,.43],[110,200,40,.23,.87],
      [150,204,44,-.3,.57],[177,197,48,.62,.91],[196,209,44,.07,.47],[239,200,45,.55,.64],
      [255,210,38,-.18,.42],[22,211,35,.09,.38],[63,213,39,-.21,.38],[139,214,36,.12,.37]]);
  }
  function mountainDive(t) {
    const s=repeat(t)*3.38, jumpOff=2.22;
    // Hold a wider view for the climb, then follow the launch.
    const follow=between(s,1.07,1.62),pan=between(s,2.34,2.80);
    const cameraX=48-39*pan*(1-between(s,2.84,3.38));
    const cameraY=25*follow+20*arc(step(s,2.11,2.545))-25*pan;
    const hops=[[0,.46,-119,12,183,153],[.46,.81,12,51,153,117],[.81,1.16,51,91,117,74],[1.16,1.53,91,137,74,30]];
    let x=137,y=30,stride=0,landing=0;
    at(cameraX,cameraY,0,1-cameraY/240,1-cameraY/220,()=>{
      drawMountain();
      for(const [i,[a,b,x0,x1,y0,y1]] of hops.entries()){
        const u=step(s,a,b),f=step(u,.17,1);
        if(s>=a&&s<b){
          x=mix(x0,x1,u);
          y=ballisticY(y0,y1,f*(b-a)*.83,(b-a)*.83);
          stride=arc(f)*(i%2?1:-1);
        }
        landing+=arc(step(s,b,b+.076));
        const dt=s-b;
        if(dt>=0&&dt<.34)for(let n=0;n<3;n++){
          const cy=y1+31-(215+57*n)*dt+gravity*dt*dt/2;
          alpha(1-between(dt,.16,.34),()=>art('coin',x1-17-(91+n*24)*dt,cy,16+n*2,-n+dt*8,1,.33+.57*Math.abs(Math.sin(dt*12+n))));
        }
      }
      const lean=arc(step(s,1.60,2.03)),coil=arc(step(s,1.969,jumpOff));
      const flight=Math.max(0,s-jumpOff),reach=between(s,2.18,2.41),extend=between(s,2.30,2.54);
      const angle=-.20*Math.abs(stride)+.15*lean-.12*coil+keyed(flight,[[0,0],[.095,-.19],[.235,.30],[.424,1.05],[.56,1.30]]);
      x+=9*lean-7*coil+flight*527;
      y+=6*landing+8*coil-293*flight+gravity*flight*flight/2;
      const size=.59+.084*reach;
      if(flight<.71){
        if(flight>.105) {
          alpha(.64*arc(step(flight,.105,.52)),()=>at(x,y,angle,1,1,()=>{
            path('M-68 -11 q-29 -2 -47 6 M-76 0 q-28 1 -53 17 M-65 13 q-20 5 -31 17',null,goldDeep,2.1);
          }));
        }
        sidePig(x,y,{size,tilt:angle,squash:1-.22*coil-.16*landing,headTilt:.12*lean-.14*reach+.1*stride,
          mood:s>1.86?'happy':'smile',blink:coil>.67||flight>.31,lookY:3*lean,
          hips:[-48,-28,30],legs:[[-16*stride-41*reach,-9*Math.abs(stride)-41*reach+7*extend],
            [16*stride-49*reach,-11*Math.max(0,stride)-19*reach-9*extend],
            [16*stride+38*reach,-10*Math.max(0,-stride)-22*reach]],
          hand:{fromX:8+9*reach,fromY:23,bend:-5+6*reach,
            x:11+14*stride+13*lean-12*coil+44*reach,
            y:45-7*Math.abs(stride)-4*lean+3*coil-11*reach}});
      }
      const e=s-jumpOff;
      if(e>0&&e<.61)for(let i=0;i<9;i++){
        const age=e-.017*i;
        if(age<0)continue;
        const bx=139+age*(i%2?117+i*17:-81-i*19);
        const by=58-(215+i%4*68)*age+gravity*age*age/2;
        alpha(1-between(age,.21,.42),()=>art('coin',bx,by,16+i%3*3,age*14,1,.22+.73*Math.abs(Math.sin(i+age*17))));
      }
      twinkles(t,[[65,155,10,.04,white],[176,96,10,.12,white],[216,152,12,.32,white],[53,183,7,.47,white],[128,48,11,.61,white]]);
    });
  }

  function dizzyOrbit(x,y,progress,opacity) {
    alpha(opacity,()=>at(x,y,0,1,1,()=>{
      const rotation=progress*tau*2.5;
      for(let i=0;i<3;i++) {
        ctx.beginPath();
        ctx.ellipse(0,i*5-7,28-i*5,7-i*1.1,-.19+i*.12,rotation+i*.78,rotation+i*.78+Math.PI*1.48);
        ctx.strokeStyle=i===1?goldDeep:'#ac7543';ctx.lineWidth=i===1?1.9:1.5;ctx.stroke();
      }
      for(let star=0;star<3;star++) {
        const angle=rotation+star*tau/3;
        const size=star===0?7:5;
        spark(33*Math.cos(angle),10*Math.sin(angle)-3,size,star===1?gold:goldLight);
      }
    }));
  }
  // Flight is measured in seconds. The snout leads, then the rump catches up.
  function dizzyPile(t) {
    const s=repeat(t)*3.34, take=.395, hit=.874, lift=1.113, land=1.505;
    const fly=step(s,take,hit), rebound=step(s,lift,land);
    const crouch=arc(step(s,.06,take)), thump=arc(step(s,hit,hit+.141));
    const buried=between(s,hit,hit+.064)*(1-between(s,1.01,lift));
    const kick=arc(step(s,.90,1.09)), settle=arc(step(s,land,1.681));
    const dizzy=step(s,1.54,2.80), shake=arc(dizzy)*Math.sin(dizzy*tau*4.5);
    const back=step(s,2.81,3.29), wind=arc(back);
    const jolt=s<hit?0:Math.sin((s-hit)*68)*Math.exp(-11*(s-hit));
    const dx=5*jolt,dy=6*thump;
    shadow(255,211,122,8);
    at(249+dx,210+dy,0,1+.035*thump,1-.05*thump,()=>{
      art('coins',5,-39,230,0,1,.86);
      for(const [i,x] of [-48,-26,-4,19,40,61].entries())
        art('coin',x,-58-10*Math.sin(i*.64),42+i%2*5,.35*Math.sin(i*7.8),1,.67);
    });
    const x=71-8*crouch+157*fly-112*rebound-45*smooth(back)+3*shake;
    shadow(x,211,42-15*arc(fly)-14*arc(rebound),5);
    const turn=between(s,1.19,1.438)*(1-between(s,2.897,3.16));
    const profileAngle=-.08*crouch+keyed(s,[[take,0],[.56,-.31],[.705,.22],[hit,1.23],
      [.948,1.53],[1.064,1.43],[lift,1.25],[1.266,-.07],[1.44,0]]);
    let y=178+6*crouch-11*wind;
    if(s>=take&&s<hit)y=ballisticY(178,79,s-take,hit-take);
    if(s>=hit&&s<lift)y=79+41*buried+4*thump;
    if(s>=lift&&s<land)y=ballisticY(79,mix(158,140,turn),s-lift,land-lift);
    if(s>=land)y=mix(y,140+15*settle-10*wind,turn);
    const tuck=arc(fly)+kick+arc(rebound),spring=between(s,.695,.89)*(1-between(s,1.14,1.25));
    const run=Math.sin(back*tau*2)*wind,flick=Math.sin((s-.90)*36);
    const spread=arc(rebound)+wind;
    const tilt=mix(profileAngle,-.29*arc(rebound)+.08*shake+.16*wind,turn);
    const side={headTilt:-.11*arc(fly)+.10*crouch,
      left:[6-21*spring+15*arc(fly)-7*crouch,43+6*spring-10*arc(fly)],
      right:[32+15*tuck-12*spring,44-10*tuck-6*spring],
      feet:[[-49-19*tuck-23*spring+10*run,44-11*tuck-17*spring+5*kick],
            [-23-8*tuck-(53+6*flick)*spring-10*run,44-4*tuck-(66-8*flick)*spring+6*kick]]};
    pivotPig(x,y,.67+.05*turn,turn,tilt,side,{
      widen:1-.22*buried,squash:1-.18*crouch+.1*buried-.21*settle,
      headTilt:.29*shake+.08*Math.sin(dizzy*tau*8)*arc(dizzy),
      happy:s>=1.34&&s<2.81?'dizzy':moodAt(s,'smile',[.32,.44,'happy'],[.68,.78,'surprised'],[2.68,2.81,'smile']),
      blink:(s>.813&&s<1.18)||(s>2.81&&s<2.92),glance:4*wind,
      left:[-54-14*spread,47-23*spread+14*shake],right:[55+13*spread,47-24*spread-14*shake],
      feet:[[-25-19*spread,91-16*spread-8*Math.max(0,shake)],[25+18*spread,91-13*spread+8*Math.min(0,shake)]]});
    dizzyOrbit(x+6*shake,y-66,dizzy,Math.min(1,arc(dizzy)*2.8));
    // These are the near side of the pile. They hide the snout at contact.
    at(dx,dy,0,1,1,()=>{
      for (const [i,b] of [[169,184],[191,166],[213,164],[238,157],[265,151],[298,160],[320,165],[346,183],
          [183,193],[213,184],[249,180],[278,178],[307,186],[341,196],[233,203],[290,202]].entries()) {
        const lean=Math.sin(i*2.394);
        art('coin',b[0]+lean*5*thump,b[1]-6*thump-(i===3||i===4||i===2?13*buried:0),40+(i%4)*4,lean*.40,1,.44+.21*(i%3===1));
      }
    });
    if(s>=hit&&s<hit+.59) {
      const e=s-hit;
      for(let i=0;i<14;i++){
        const sign=i%2?1:-1, dt=e-(i%3)*.021;
        if(dt<0)continue;
        const bx=251+sign*(12+(120+i%7*35)*dt);
        const by=147-(324+(i*79)%358)*dt+gravity*dt*dt/2;
        if(by<174)alpha(1-step(by,147,174),()=>art('coin',bx,by,15+i%3*3,dt*sign*11,1,.18+.82*Math.abs(Math.cos(i+dt*14))));
      }
      if(e<.21) alpha(arc(e/.21),()=> {
        path('M192 121 l-27 -9 13 -6 -11 -15 29 12 -12 6Z M294 112 l20 -21 -1 14 18 -1 -28 17 2 -10Z',goldLight,goldDeep,1.7);
        spark(164,138,10,white);spark(337,125,10,white);
      });
    }
    twinkles(t,[[291,114,9,.01],[358,170,8,.37],[200,155,8,.51]]);
  }

  function cashRegister(t) {
    const press=between(t,.07,.19)*(1-between(t,.23,.33));
    const tap=between(t,.183,.208)*(1-between(t,.218,.254));
    const push=between(t,.49,.615)*(1-between(t,.794,.92));
    const open=keyed(t,[[0,0],[.21,0],[.307,1],[.335,.96],[.366,1],[.64,1],[.79,0]]);
    const drawerY=144+55*open;
    const stepIn=press+push, stepOut=arc(step(t,.22,.395)), check=arc(step(t,.35,.56));
    const px=108+26*stepIn-7*stepOut, py=109-10*press+push*(7*open-8*(1-open))+3*check-4*stepOut;
    shadow(257,169,114,8);
    shadow(266,170+40*open,94,9);
    // Register, back to front. The far left key is a brass release lever.
    box(253,42,27,29,6,'#965566',ink,2.5);
    box(216,16,104,39,8,'#d88891',ink,2.9);
    box(222,22,92,27,5,'#344f50',ink,1.9);
    const display = t>.22&&t<.87 ? 'PAID' : payment && payment.length<=12 ? payment : 'BILL';
    label(display,268,36,Math.min(17,130/display.length),'#fcf4c0','monospace');
    path('M172 121 L196 68 Q199 61 209 61 H326 Q336 61 339 68 L362 122 V159 H172Z','#bf6979',ink,3);
    path('M174 121 L196 68 Q199 61 207 61 H327 Q336 61 339 69 L360 121Z','#eda6a9',ink,2.5);
    path('M188 115 L207 72 H327 L346 115Z','#774546',ink,2);
    for(let row=0;row<3;row++)for(let col=0;col<7;col++){
      const x=209-5*row+col*(16.9+row*1.54),y=75+row*13;
      box(x,y+1,14+row,10,2,'#ab7068',ink,1);
      box(x,y,14+row,8,2,col===6?'#86b396':col===0?'#f8cb70':'#fce4ca',ink,1);
    }
    box(172,119,190,42,6,'#bd727e',ink,2.8);
    path('M180 124 H354',null,'#f7beba',2);
    box(178,133,177,23,4,'#6d4445',ink,1.9);
    ctx.save();
    ctx.beginPath();ctx.rect(177,136,180,83);ctx.clip();
    at(0,drawerY,0,1,1,()=>{
      box(180,-65,173,66,3,'#80575a',ink,2.5);
      for(let i=0;i<5;i++){
        const x=183+i*34;
        box(x,-62,31,36,2,'#47393a','#bd9090',1.1);
        art('bill',x+15.5,-44,36,Math.PI/2,1,1.48);
        path('M'+(x+7)+' -60 v10 h16 v-10',null,'#d8d6bd',2);
        box(x,-25,31,17,2,'#543f43','#bc9490',1.1);
        for(let j=0;j<=i%3+1;j++)art('coin',x+8+j*5.2,-17+(j%2?2:-1),12+(i%2)*2,-.3+.2*j,1,.73);
      }
    });
    ctx.restore();
    box(180,drawerY-7,173,18,3,'#de939b',ink,2.5);
    path('M186 '+(drawerY-4)+' h160',null,'#ffd6c9',1.6);
    box(248,drawerY-1,36,6,3,'#f7cd84',ink,1.6);
    path('M216 128 H199 V'+(139+tap*5),null,ink,9);
    path('M216 128 H199 V'+(139+tap*5),null,goldDeep,5);
    box(185,135+tap*5,29,12,5,gold,ink,2.2);
    path('M190 '+(138+tap*5)+' h16',null,goldLight,2.5);
    shadow(px-3,213,68,7);
    const scale=1.04;
    // Reach with the hoof next to the register. Plant the trailing foot,
    // step the other one forward, then reverse the step after the latch.
    const hx=mix(51,(198-px)/scale,stepIn);
    const hy=mix(mix(55+3*check,(142+5*tap-py)/scale,press),(drawerY+3-py)/scale,push);
    const stride=arc(step(t,.07,.19))+arc(step(t,.23,.33))+arc(step(t,.49,.615))+arc(step(t,.794,.92));
    frontPig(px,py,{size:scale,glance:4-4*check,happy:moodAt(t,'smile',[.193,.235,'surprised'],[.274,.332,'happy'],[.866,.934,'smile']),
      headTilt:.10*check+.08*stepIn-.14*stepOut,blink:arc(step(t,.776,.818))**2+arc(step(t,.027,.071))**2,
      left:[-52-9*stepIn,53+9*push-9*check],right:[hx,hy],elbows:[-9,12-7*push],
      feet:[[(85-px)/scale,(205-py)/scale],[(135+32*stepIn-px)/scale,(205-py-11*stride)/scale]],
      knees:[-7,9+9*push*open]});
    twinkles(t,[[344,47,11,.21],[369,79,8,.24],[217,35,7,.23]]);
  }

  function fan(x,y,fanned,mirror,outward=0) {
    const side=mirror?1:-1;
    for(let index=0;index<4;index++) {
      const offset=(index-1.5)*fanned;
      art('bill',x+offset*(mirror?-8:8)+side*outward,y-12-Math.abs(offset)*2,60,
        -Math.PI*.50+offset*.32*(mirror?-1:1)+side*outward*.036,1,.92);
    }
    hoofTip(x,y+2,17,side*(Math.PI-.17));
  }
  function cashDance(t, alternating = false) {
    const phase=repeat(t)*tau*3,beat=Math.sin(phase);
    const pulse=Math.cos(phase)**2,weight=Math.sin(phase-.16);
    const hands=Math.sin(phase-.31);
    const lift=.5+.43*Math.cos(2*phase-.56);
    const left=waveHand(-1,alternating?-.22-.94*hands:.15-1.17*lift,42);
    const right=waveHand(1,alternating?-.22+.94*hands:.15-1.17*lift,42);
    const x=200+13*weight,y=130-14*pulse,size=.88,tilt=weight*.115;
    const feet=[-1,1].map(side=>{
      const curl=Math.max(0,-side*beat)**2;
      const hop=14*between(pulse,.12,1);
      return localFoot(200+side*(22+19*curl)-x,212-y-hop-21*curl,tilt,size);
    });
    shadow(200,221,85-9*pulse);
    frontPig(x,y,{size,tilt,happy:'happy',feet,grip:true,
      headTilt:-.20*weight,blink:arc(step(t,.474,.519))**2,left,right,elbows:[-9+6*beat,9+6*beat],
      hands:(l,r)=>{
        const flair=alternating?12:3;
        fan(l[0],l[1],.85,false,flair);
        fan(r[0],r[1],.85,true,flair);
      }});
    twinkles(t,[[103,58,8,.12],[297,61,9,.29],[310,137,7,.46],[90,124,7,.6]]);
  }
  function satchel(open,stretch) {
    const belly=44+4*stretch;
    const mouth=5+17*open;
    path(`M-39 -23 Q-30 -7 -${belly-3} 8 Q-${belly+16} 26 -${belly+8} 38 Q-39 51 -8 51 Q23 56 ${belly} 43 Q${belly+12} 33 ${belly+6} 19 Q39 2 39 -24Z`,'#689681',greenInk,3.2);
    path(`M-40 -16 Q-30 -3 -38 19 Q-46 35 -31 44 Q-25 47 -10 47 Q-28 51 -43 42 Q-54 31 -46 17Z`,'#4e7768');
    path('M25 -8 Q26 7 37 16 Q48 27 43 37 M-36 23 Q-31 35 -19 35 M11 44 Q25 44 36 37',null,'#41695a',2.2);
    oval(0,-22,43,mouth,'#304f45',greenInk,3);
    if(open>.25) path(`M-32 -22 Q0 ${-25+mouth*.75} 30 -20 Q16 ${-14+mouth*.46} -1 ${-19+mouth*.52} Q-18 ${-17+mouth*.46} -32 -22Z`,'#42685b');
    path(`M-42 -22 Q-28 ${-23+mouth*1.12} 1 ${-22+mouth} Q30 ${-23+mouth*.94} 42 -22 Q43 -18 38 -15 Q8 ${-16+mouth} -19 ${-18+mouth*.8} Q-34 ${-19+mouth*.42} -42 -22Z`,'#7ba895',greenInk,1.9);
    path(`M-34 ${-19+mouth*.50} Q-5 ${-18+mouth*1.11} 28 ${-20+mouth*.57}`,null,'#a1bdab',1.5);
  }
  function emptySatchel(t) {
    const present=keyed(t,[[0,0],[.10,0],[.39,1],[.68,1],[.93,0],[1,0]]);
    const open=keyed(t,[[0,.14],[.16,.14],[.43,1],[.70,1],[.96,.14],[1,.14]]);
    const inspect=arc(step(t,.25,.82)), shiver=arc(step(t,.41,.85))*Math.sin(t*tau*5);
    const bagX=202+5*present+2*shiver,bagY=177-5*present;
    const pigX=198-6*present,pigY=94-5*inspect,angle=.07-.10*present+.05*shiver,size=.96;
    const bagWidth=.90,bagHeight=.78;
    const grip=(side)=>{
      const x=side*38*bagWidth,y=(-24+side*2*shiver)*bagHeight;
      return [bagX+x*Math.cos(angle)-y*Math.sin(angle),bagY+x*Math.sin(angle)+y*Math.cos(angle)];
    };
    const left=grip(-1),right=grip(1);
    shadow(198,214,90);
    const local=([x,y])=>[(x-pigX)/size,(y-pigY)/size];
    frontPig(pigX,pigY,{size,grip:true,happy:'sad',headTilt:.16*inspect-.12*open,glance:inspect*3,
      left:local(left),right:local(right),elbows:[-12+6*shiver,12+6*shiver],
      blink:arc(step(t,.69,.736))**2,feet:[[-25-8*present,91],[25+8*present,91]]});
    at(bagX,bagY,angle,bagWidth,bagHeight,()=>satchel(open,present));
    hoofTip(...left,14,-.48);
    hoofTip(...right,14,.48);
    alpha(arc(step(t,.44,.85))*.78,()=>path('M254 116 l11 -7 M260 127 l12 -2',null,'#6b826f',2.3));
  }

  function goldDance(t) {
    const phase=repeat(t)*tau;
    const sway=Math.sin(phase*3),wave=Math.sin(phase*3-.31);
    const hop=sway*sway;
    shadow(204,211,141,9);
    art('coins',100,169,188,-.04,1,.91);
    art('coins',303,163,178,.12,1,1.02);
    frontPig(203+28*sway,128-31*hop,{size:.88,tilt:.16*sway,happy:'happy',headTilt:-.20*wave,
      feet:[[-25-20*sway,91-18*Math.max(0,sway)**2],[25-20*sway,91-18*Math.max(0,-sway)**2]],
      knees:[-12+8*sway,12+8*sway],left:waveHand(-1,-.42+.76*wave,43),right:waveHand(1,-.42-.76*wave,43)});
    art('coins',203,206,238,-.04,1,.42);
    coinBurst(215,184,step(t,.10,.37),6,89);
    coinBurst(217,183,step(t,.48,.81),7,91);
    twinkles(t,[[71,87,11,.28],[303,78,12,.31],[338,116,8,.35],[172,43,8,.53]]);
  }
  const scenes = {
    ...createSlapstick({
      ctx,ink,eye,rose,scarf,greenInk,green,paleGreen,
      gold,goldLight,goldDeep,paper,slate,blue,white,tau,
      at,path,oval,box,art,alpha,spark,shadow,twinkles,label,hoofTip,frontPig,sidePig,
      mix,step,between,keyed,repeat,arc,coinStack,dizzyOrbit,moodAt,
    }),

    'slot-dance': deposit,
    'bill-rain': billRain,
    'cash-bath': cashBath,
    'thinking-chart': thinkingChart,
    'portrait-bill': portraitBill,
    'coin-flip': coinFlip,
    'giant-coin': giantCoin,
    'bill-airplane': airplane,
    'bill-surf': billSurf,
    'coin-mountain': mountainDive,
    'coin-pile-dizzy': dizzyPile,
    'cash-register': cashRegister,
    'cash-hoof-dance': cashDance,
    'cash-hoof-alternating': progress => cashDance(progress,true),
    'empty-satchel': emptySatchel,
    'gold-dance': goldDance,
  };
  return {
    draw(id, progress) {
      ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
      ctx.clearRect(0,0,W,H);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      scenes[id](Math.max(0,Math.min(1,progress)));
    },
  };
}
