import type { Shift } from './shift.ts';

export function summarize(shift: Shift) {
  const served = shift.delivered + shift.missed;
  const onTime = served ? Math.round(100 * shift.delivered / served) : 0;
  const pickup = shift.pickupCount ? Math.round(10 * shift.pickupSeconds / shift.pickupCount) / 10 : null;
  let profile = { name:'Finding your rhythm', reason:'Deliver three orders to get a clearer picture of how you manage the office.' };
  if (shift.delivered >= 3) {
    if (shift.parallelSeconds >= 3) profile = { name:'Flow Manager', reason:'You kept multiple desks working at the same time.' };
    else if (onTime >= 80) profile = { name:'Deadline Guardian', reason:'You consistently got folders back before clients lost patience.' };
    else profile = { name:'Hands-on Coordinator', reason:'You stayed close to individual jobs. Try starting a second one while a desk is busy.' };
  }
  return {
    score:shift.score, level:shift.level, delivered:shift.delivered, missed:shift.missed,
    onTime, pickup, coffee:shift.coffeeCount, duration:shift.clock, profile,
    tip: pickup !== null && pickup >= 3 ? 'Collect finished folders sooner to free up desks.' :
      shift.missed ? 'Watch the shortest patience bar before picking up a new brief.' :
      'Use time between handoffs to prepare for the next order or refill energy.',
  };
}
