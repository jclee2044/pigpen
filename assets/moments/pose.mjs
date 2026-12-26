// All poses use local drawing units and absolute scene time. Seeking to a
// poster or resuming an offscreen card must give exactly the same pose.
function ramp(value, start, end) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)))
  return t * t * (3 - 2 * t)
}

// One stride, measured in cycles and distance travelled. The foot moves
// backwards at ground speed in stance. An eased return keeps that velocity
// at both joins, with the heel leading the toe through the recovery.
export function strideAt(cycle, distance, height, stance = .4) {
  const phase = cycle - Math.floor(cycle)
  const swing = Math.max(0, (phase - stance) / (1 - stance))
  const heel = Math.sin(Math.PI * swing) ** 2
  return [
    distance * (stance / 2 - phase + ramp(swing, 0, 1)),
    -height * heel * (1 + .3 * Math.sin(2 * Math.PI * swing)),
  ]
}

// Send the lifted foot around the belly, leaving the supporting foot down.
// Easing the lift avoids a hard change in speed as the feet swap roles.
export function kickFeet(kick) {
  return [-1, 1].map(side => {
    const lift = Math.max(0, -side * kick)
    const curl = lift * ramp(lift, 0, 12)
    return [side * (24 + .82 * curl), 91 - .77 * curl]
  })
}

// Keep a grip exact through the working range, then ease the last three
// units of extension. Limit the curved arm as well as its straight span.
// For a quadratic with control offset b from the midpoint, the mean squared
// speed is span² + 4|b|²/3. Its square root bounds the length of the curve.
export function fitArm(root, target, [bendX, bendY]) {
  const [sx, sy] = root
  const dx = target[0] - sx, dy = target[1] - sy
  const distance = Math.hypot(dx, dy)
  const span = distance <= 42 ? distance : 42 + 3 * Math.tanh((distance - 42) / 3)
  const hand = distance <= 42 ? target : [sx + dx * span / distance, sy + dy * span / distance]
  const room = Math.sqrt(.75 * (47 ** 2 - span ** 2))
  const bend = Math.hypot(bendX, bendY)
  const flex = bend ? room * Math.tanh(bend / room) / bend : 0
  const elbow = [(sx + hand[0]) / 2 + bendX * flex, (sy + hand[1]) / 2 + bendY * flex]
  return { root, elbow, hand }
}

// Local anchors for an upright pig. Keep the feet and prop targets in
// their original coordinates while opening up space below the chin.
export const frontPose = {
  headLift: 23,
  shoulderX: 36, shoulderY: 50,
  bellyY: 58, bellyRadiusY: 18,
}

// The shoulder belongs to the ribcage. A raised hoof opens the elbow out
// around the cheek without pulling the shoulder up the side of the head.
export function armPose(side, [x, y], bend, profile = 0) {
  const front = 1 - profile
  const { shoulderX, shoulderY } = frontPose
  const sx = side * shoulderX * front + (side < 0 ? -10 : 22) * profile
  const sy = shoulderY * front + (side < 0 ? 14 : 23) * profile
  const raise = ramp(shoulderY - y, 0, 36)
  const across = ramp(shoulderX - side * x, 0, 38)
  const distance = Math.hypot(x - sx, y - sy)
  const fold = 1 - ramp(distance, 18, 43)
  const reach = ramp(distance, 0, 16)
  const outward = (3 + 13 * raise + 9 * across + 6 * fold) * front
  const drop = (7 + 9 * fold + 8 * across) * front + 6 * profile
  const arm = fitArm([sx, sy], [x, y], [(side * outward + bend * .45) * reach, drop * reach])
  const [ex, ey] = arm.elbow, [hx, hy] = arm.hand
  // Project a little wrist depth to avoid a flip when the elbow is hidden.
  const pitch = Math.atan2(ey - hy, Math.hypot(ex - hx, 12))
  const angle = -side * (Math.PI / 2 + pitch + .7 * across * front)
  return { ...arm, angle }
}

// Convert a world-space contact to the tilted body's local coordinates.
// The belly can sway over the supporting leg without dragging the hoof.
export function localFoot(dx, dy, tilt, size) {
  const c = Math.cos(tilt), s = Math.sin(tilt)
  return [(dx * c + dy * s) / size, (dy * c - dx * s) / size]
}
