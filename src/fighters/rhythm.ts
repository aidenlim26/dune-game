/**
 * One cycle is two steps. The 2.5–4.5 m/s band follows the mean cadence
 * from Fukuchi's running dataset as analysed in the open run-cycle project:
 * https://github.com/htlin222/walk-cycle-animation#run-cycle
 * Ease out of marching before that band, then extrapolate for the sprint.
 * Drive audio and visible contact from the same clock.
 */
export function cyclesPerSecond(speed: number, run: number) {
  const jog = Math.min(1, Math.max(0, (speed - 1.65) / .85))
  const f = Math.min(1, Math.max(0, (speed - .65) / .65))
  const march = speed / (.56 / .55 + .39 * f * f * (3 - 2 * f))
  const pace = 1.34 + .091 * (Math.min(speed, 4.5) - 2.5) + .129 * Math.max(0, speed - 4.5)
  return march + jog * jog * (3 - 2 * jog) * (pace + .028 * run - march)
}
