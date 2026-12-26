import { describe, expect, it } from 'vitest'
import { armPose, fitArm, frontPose, kickFeet, localFoot, strideAt } from '../../../assets/moments/pose.mjs'

describe('Sir Pennysworth poses', () => {
  it('plants a hoof as the body travels and lifts it only during recovery', () => {
    for (const stance of [.29, .33, .4]) {
      for (let frame = 0; frame < 100; frame++) {
        const phase = frame / 100
        const [x, y] = strideAt(phase, 64, 13, stance)
        if (phase <= stance) {
          expect(x + 64 * phase).toBeCloseTo(32 * stance)
          expect(Math.abs(y)).toBe(0)
        } else {
          expect(y).toBeLessThan(0)
        }
      }
    }
  })

  it('carries velocity through toe-off, touchdown and the loop boundary', () => {
    const dt = .00001
    for (const time of [0, .4, 1, 1.4]) {
      const [x, y] = strideAt(time, 66, 12)
      for (const delta of [dt, -dt]) {
        const [nextX, nextY] = strideAt(time + delta, 66, 12)
        expect((nextX - x) / delta).toBeCloseTo(-66, 1)
        expect((nextY - y) / delta).toBeCloseTo(0, 1)
      }
    }
  })

  it('keeps the dance contact in place while the belly rocks', () => {
    for (const tilt of [-.18, -.05, 0, .1, .18]) {
      const [x, y] = localFoot(13, 81, tilt, .88)
      expect(.88 * (x * Math.cos(tilt) - y * Math.sin(tilt))).toBeCloseTo(13)
      expect(.88 * (x * Math.sin(tilt) + y * Math.cos(tilt))).toBeCloseTo(81)
    }
    expect(kickFeet(0)).toEqual([[-24, 91], [24, 91]])
    const [raised, planted] = kickFeet(18)
    expect(planted).toEqual([24, 91])
    expect(raised[0]).toBeLessThan(-34)
    expect(raised[1]).toBeLessThan(82)
    expect(kickFeet(-18)).toEqual([[-24, 91], [-raised[0], raised[1]]])
  })

  it('does not flip a hoof as a foreshortened arm passes through vertical', () => {
    for (const side of [-1, 1]) {
      for (const profile of [0, .25, .5, .75, 1]) {
        let previous: number | undefined
        for (let x = -10; x <= 90; x++) {
          const { angle } = armPose(side, [side * x, 8], side * 12, profile)
          if (previous !== undefined) expect(Math.abs(angle - previous)).toBeLessThan(.1)
          previous = angle
        }
      }
    }
  })

  it('keeps the chest visible and both the chin and pocket within reach', () => {
    const chin = 54 - frontPose.headLift
    const scarfTip = 73 - frontPose.headLift
    const bellyBottom = frontPose.bellyY + frontPose.bellyRadiusY
    expect(bellyBottom - chin).toBeGreaterThanOrEqual(44)
    expect(bellyBottom - scarfTip).toBeGreaterThanOrEqual(25)
    const thinking = [26, 43 - frontPose.headLift]
    const pocket = [(136 - 140) / .89, (183 - 129) / .89]
    for (const target of [thinking, pocket]) {
      const { root, hand } = armPose(1, target, 21)
      expect(root[1]).toBeGreaterThan(chin)
      expect(root[1]).toBeLessThan(bellyBottom)
      expect(hand).toEqual(target)
    }
  })

  it('keeps the shoulder on the torso while the elbow opens around the cheek', () => {
    const left = armPose(-1, [-65, 28], -12)
    const right = armPose(1, [65, 28], 12)
    expect(right.root).toEqual(armPose(1, [26, 43], 21).root)
    expect(right.elbow[0]).toBeGreaterThan(60)
    expect(right.elbow[1]).toBeGreaterThan(right.hand[1])
    expect(left.root).toEqual([-right.root[0], right.root[1]])
    expect(left.elbow).toEqual([-right.elbow[0], right.elbow[1]])
    expect(left.hand).toEqual([-right.hand[0], right.hand[1]])
    expect(left.angle).toBe(-right.angle)
  })

  it('preserves grip positions and eases into full extension without a stop', () => {
    const root = [33, 54]
    const reach = (d: number) => fitArm(root, [33 + d, 54], [10, 8]).hand[0] - 33
    for (const d of [0, 12, 25, 41, 42]) expect(reach(d)).toBe(d)
    expect((reach(42.01) - reach(42)) / .01).toBeCloseTo(1, 4)
    expect(reach(44)).toBeGreaterThan(43)
    expect(reach(44)).toBeLessThan(44)
    expect(reach(100)).toBeCloseTo(45)
  })

  it('limits the entire arm curve, including high reaches and tightly folded elbows', () => {
    for (const side of [-1, 1]) {
      for (const profile of [0, .25, .5, .75, 1]) {
        for (const [x, y] of [[0, 69], [26, 43], [33, 54], [72, 0], [85, -40], [100, 64]]) {
          const { root, elbow, hand } = armPose(side, [side * x, y], side * 25, profile)
          const span = Math.hypot(hand[0] - root[0], hand[1] - root[1])
          expect(span).toBeLessThanOrEqual(45.000001)
          let length = 0
          let previous = root
          for (let i = 1; i <= 32; i++) {
            const u = i / 32
            const point = root.map((v: number, j: number) =>
              v * (1 - u) ** 2 + 2 * (1 - u) * u * elbow[j] + hand[j] * u ** 2,
            )
            length += Math.hypot(point[0] - previous[0], point[1] - previous[1])
            previous = point
          }
          expect(length).toBeLessThanOrEqual(47)
        }
      }
    }
  })
})
