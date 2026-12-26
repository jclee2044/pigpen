// Local copy of PigPen’s drawing primitives and mascot poses from
// assets/moments/renderer.mjs. Keeps the preview usable directly over file://.
window.penArt = function penArt(ctx, assets) {
  const ink = '#71363c', eye = '#41272b', pink = '#ffb4c3', rose = '#f48da3';
  const lightPink = '#ffe2e8', hoof = '#d96f87', shade = '#f7a9b8';
  const scarf = '#49852e', scarfShade = '#38682a';
  const goldLight = '#ffe395';
  const white = '#fff9ec';
  const tau = Math.PI * 2;
  const paths = new Map();

  const mix = (a, b, t) => a + (b - a) * t;
  const step = (t, from, until) => Math.max(0, Math.min(1, (t - from) / (until - from)));
  const smooth = t => t * t * (3 - 2 * t);
  const easeOut = t => 1 - (1 - t) ** 3;
  const arc = t => Math.sin(Math.PI * t);
  const between = (t, from, until) => smooth(step(t, from, until));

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
  function limb(x, y, toX, toY, bend = 0, width = 14, end = true) {
    const d = `M${x} ${y} Q${(x+toX)/2+bend} ${(y+toY)/2+Math.abs(bend)*.4} ${toX} ${toY}`;
    path(d, null, ink, width + 4);
    path(d, null, shade, width);
    if (end) oval(toX, toY, width*.57, width*.51, hoof, ink, 2);
  }
  function expression(mood) {
    const mouths = {
      happy: 'M-17 37 Q0 56 18 35 Q11 61 -3 56 Q-13 52 -17 37Z',
      think: 'M-9 43 Q-1 38 10 43',
      sad: 'M-12 45 Q0 34 13 45',
      dizzy: 'M-12 42 Q-2 32 10 43 Q15 51 9 53 Q-1 56 -12 42Z',
      surprised: 'M-10 38 Q0 29 10 39 Q14 51 1 54 Q-12 52 -10 38Z',
      smile: 'M-13 43 Q0 52 15 41',
    };
    path(mouths[mood] || mouths.smile, ['happy','surprised','dizzy'].includes(mood) ? ink : null, ink, 2.8);
    if (mood === 'happy') path('M-7 52 Q0 46 9 50 Q4 56 -2 55Z', hoof);
  }
  function head(mood = 'smile', glance = 0, blink = false) {
    path('M-52 -14 C-72 -24 -68 -52 -54 -57 Q-37 -63 -24 -45 M24 -45 Q39 -69 54 -56 C69 -45 63 -27 54 -13', shade, ink, 3.1);
    path('M-53 -31 Q-61 -48 -51 -49 L-36 -40Z M34 -40 Q47 -55 53 -46 L52 -32Z', hoof);
    path('M-61 7 C-63 -27 -40 -45 -4 -46 C31 -49 61 -29 62 5 C64 37 39 53 2 54 C-35 55 -60 39 -61 7Z', pink, ink, 3.1);
    path('M-18 -36 Q-3 -41 12 -39', null, ink, 5.3);
    path('M-18 -37 Q-3 -42 12 -40', null, '#a45362', 1.5);
    oval(-42, 20, 10, 6.5, rose);
    oval(42, 20, 10, 6.5, rose);
    path('M-45 19 l-2 4 M-39 18 l-2 4 M40 18 l-2 4 M46 19 l-2 4', null, hoof, 1.4);
    if (mood === 'dizzy') {
      path('M-28 0 q-4 -8 4 -9 q9 -1 9 6 q0 7 -8 7 q-5 0 -4 -4 q1 -4 5 -2 M20 0 q-5 -7 3 -9 q9 -1 9 6 q0 7 -8 7 q-5 0 -4 -4 q1 -4 5 -2', null, ink, 2.3);
    } else if (blink) {
      path('M-30 6 Q-24 10 -18 6 M18 6 Q24 10 30 6', null, ink, 2.8);
    } else {
      const browOffset = mood === 'surprised' ? -6 : 0;
      if (mood === 'sad') path('M-31 -6 Q-26 -8 -18 -15 M18 -15 Q25 -7 31 -6', null, ink, 2.55);
      else path(`M-32 ${-7+browOffset} Q-26 ${-13+browOffset} -20 ${-9+browOffset} M18 ${-9+browOffset} Q24 ${-14+browOffset} 31 ${-8+browOffset}`, null, ink, 2.25);
      for (const x of [-24, 24]) {
        oval(x + glance, 4, 4.7, mood === 'surprised' ? 7.7 : 6, eye);
        oval(x + glance + 1.2, 1.6, 1.45, 1.9, white);
      }
    }
    oval(0, 20, 17.8, 12.5, rose, ink, 2.2);
    oval(-6.3, 20, 2.1, 4, '#9b475a');
    oval(6.3, 20, 2.1, 4, '#9b475a');
    at(0,-9,0,1,.96,() => expression(mood));
    path('M-44 -23 l4 -4 M-35 -30 l2 -2', null, lightPink, 3.7);
  }
  function frontPig(x, y, options = {}) {
    const { size = 1, tilt = 0, squash = 1, happy = 'smile', glance = 0, blink = false,
      left = [-48,31], right = [48,31], kick = 0, feet, knees = [-5,5], elbows = [-9,9],
      headTilt = 0, hands, pocket = false, headOnly = false } = options;
    const [leftFoot,rightFoot]=feet ?? [[-24-kick*.36,91-Math.max(0,kick)],[24-kick*.36,91+Math.min(0,kick)]];
    at(x, y, tilt, size, size * squash, () => {
      if (headOnly) {
        at(0,0,headTilt,1,1,() => head(happy,glance,blink));
        return;
      }
      path('M-38 56 C-56 66 -67 53 -58 48 Q-51 45 -50 51 Q-51 55 -56 53', null, ink, 3);
      path('M-33 22 Q-50 43 -44 72 Q-36 87 0 86 Q36 88 44 72 Q50 43 33 22Z', shade, ink, 3);
      limb(-23,69,...leftFoot,knees[0],16);
      limb(22,69,...rightFoot,knees[1],16);
      if (left) limb(-29,44,...left,elbows[0],15);
      if (right) limb(29,44,...right,elbows[1],15);
      path('M-36 43 Q-65 36 -64 50 Q-53 59 -39 49 Q-56 56 -57 65 Q-44 69 -30 53', scarf, ink, 2.4);
      path('M-38 43 Q0 58 38 43 Q28 65 1 73 Q-20 63 -38 43Z', scarf, ink, 2.5);
      path('M-23 52 Q0 63 23 53 Q0 67 -23 52Z', scarfShade);
      if(pocket) {
        path('M-21 65 Q-8 68 6 63 L6 78 Q-5 84 -19 76Z','#70944b',ink,1.65);
        path('M-20 67 Q-8 70 5 65',null,'#bacb82',1.4);
      }
      at(0,0,headTilt,1,1,() => head(happy,glance,blink));
      if (hands) hands(left, right);
    });
  }
  function sidePig(x, y, options = {}) {
    const { size = 1, tilt = 0, squash = 1, widen = 1, face = 1, mood = 'smile',
      hand, rearHand, feet = 0, legs, headTilt = 0, slot = -34 } = options;
    at(x, y, tilt, size * widen * face, size * squash, () => {
      path('M-65 10 Q-89 19 -86 5 Q-82 -2 -77 4 Q-73 11 -82 10', null, ink, 3);
      (options.hips || [-51,-16,26]).forEach((xPos,index) => {
        const [legX,legY] = legs?.[index] ?? [feet*.34,-Math.max(0,feet*Math.sign(xPos))];
        limb(xPos,25,xPos+legX,44+legY,index===1?-5:5,14);
      });
      if (rearHand) limb(-6,18,rearHand[0],rearHand[1],-8,12);
      path('M-70 9 C-73 -21 -53 -35 -24 -37 C10 -40 41 -22 43 4 C46 31 18 42 -16 41 C-50 41 -67 29 -70 9Z', shade, ink, 3.2);
      path('M-51 -22 Q-40 -29 -30 -28', null, lightPink, 3.5);
      path(`M${slot-15} -31 Q${slot-2} -40 ${slot+13} -35`,null,ink,6.5);
      path(`M${slot-13} -33 Q${slot-2} -38 ${slot+10} -36`,null,'#a45362',1.8);
      path('M-2 10 Q5 25 19 30 Q10 45 -18 49 Q-6 34 -2 10Z', scarf, ink, 2.5);
      path('M-10 19 Q-33 22 -35 35 Q-20 36 -9 28 Q-25 41 -20 48 Q-7 43 -1 27Z', scarf, ink, 2.1);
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
        if (options.blink) path('M27 -8 Q33 -14 39 -8',null,ink,2.8);
        else {
          const gx=options.look || 0, gy=options.lookY || 0;
          oval(33+gx, -10+gy, worried ? 4.8 : 3.9, 5.8, eye);
          oval(34+gx, -12+gy, 1.2, 1.8, white);
        }
        if (mood === 'happy') {
          path('M31 20 Q42 25 52 16 Q47 32 37 29Z', ink, ink, 1.7);
          path('M37 28 Q41 24 46 25 L43 29Z', hoof);
        } else path(worried ? 'M32 24 Q40 17 47 22' : 'M32 22 Q40 28 48 20', null, ink, 2.1);
      });
      if (hand && !hand.draw) limb(hand.fromX ?? 6, hand.fromY ?? 19, hand.x, hand.y, hand.bend ?? 12, 12);
      if (hand?.draw) hand.draw();
    });
  }

  return { sidePig, frontPig, shadow, art, spark, oval, path, at, alpha, step, between, arc, easeOut, mix, tau }
}
