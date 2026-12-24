// The coach for weights: fixed rules that say when to go up, stay or go down.
// A performance is a done exercise: { sets, reps, weight, feel, target: { sets, reps } }

export const FEELINGS = [{ id: 'easy', name: 'קל' }, { id: 'right', name: 'בדיוק' }, { id: 'hard', name: 'קשה' }, { id: 'pain', name: 'כאב' }];
const MOST_REPS = 20;
const STEP = 2.5;

// The step and the target that were changed by hand come before those of the plan
export const stepOf = (workoutPlan, info, id) => workoutPlan.coach?.[id]?.step ?? info?.step ?? STEP;

export function plannedTarget(workoutPlan, exercise) {
  const id = exercise.exercise_id;
  const plans = [...(workoutPlan.rotation?.workouts ?? []), ...Object.values(workoutPlan.days ?? {})];
  const planned = plans.flatMap((plan) => plan.exercises ?? []).find((item) => item.exercise_id === id) ?? exercise;
  return targetOf(workoutPlan, planned);
}

// The same exercise can have fewer sets in another workout
export function targetOf(workoutPlan, planned) {
  const { sets = planned.sets, reps = planned.reps } = workoutPlan.coach?.[planned.exercise_id] ?? {};
  return { sets, reps };
}

// The weight that was used before it was logged here
export const startOf = (workoutPlan, id) => workoutPlan.coach?.[id]?.start ?? null;

// history: rows of { date, workout }, newest first. Gives the same order.
export const performances = (history, id, beforeDate = null) => history
  .filter((row) => beforeDate === null || row.date < beforeDate)
  .flatMap(({ date, workout }) => (workout?.exercises ?? []).filter((exercise) => exercise.exercise_id === id && exercise.done).map((exercise) => ({ ...exercise, date })));

// The best so far, without the day itself. null when it was never logged before, because a first time is no record.
export function bestOf(history, id, exceptDate) {
  const done = performances(history, id).filter(({ date }) => date !== exceptDate);
  const weights = done.map(({ weight }) => weight).filter((weight) => weight > 0);
  if (weights.length) return { weight: Math.max(...weights) };
  return done.length ? { reps: Math.max(...done.map(({ reps }) => reps)) } : null;
}

export function isRecord(best, { weight, reps, feel }, bodyweight = false) {
  if (!best || feel === 'pain') return false;
  if (best.weight) return weight > best.weight;
  return Boolean(bodyweight) && !weight && reps > best.reps;
}

const round = (number) => Math.round(number * 100) / 100;
const kilos = (weight) => `${weight} ק"ג`;

// Gives { weight, reps, move: up | stay | down | first, reason }. weight is null when it is not known yet.
export function suggest(done, target, { step = STEP, bodyweight = false, start = null } = {}) {
  // Exercises without a weight go up in repetitions
  const byReps = bodyweight && !(done[0]?.weight > 0);
  const list = byReps ? done : done.filter(({ weight }) => weight !== null && weight !== undefined);
  const [last, before] = list;
  if (!last && start) return { weight: start, reps: target.reps, move: 'first', reason: 'זה המשקל שלך עכשיו. אפשר לשנות.' };
  if (!last) {
    return {
      weight: null, reps: target.reps, move: 'first',
      reason: byReps ? 'בפעם הראשונה עושים כמה שיוצא בתנועה נקייה.' : 'משקל ראשון: כזה שבו שתי החזרות האחרונות קשות, אבל התנועה עדיין נקייה.',
    };
  }

  const goalOf = (item) => item.target ?? target;
  const isFull = (item) => item.sets >= goalOf(item).sets && item.reps >= goalOf(item).reps;
  const isSame = Boolean(before) && (byReps ? goalOf(before).reps === goalOf(last).reps : before.weight === last.weight);
  const level = byReps ? (isFull(last) ? Math.max(goalOf(last).reps, last.reps) : goalOf(last).reps) : last.weight;
  const text = byReps ? `${level} חזרות` : kilos(level);
  const to = (value, move, reason) => (byReps
    ? { weight: null, reps: value, move, reason }
    : { weight: round(value), reps: target.reps, move, reason });
  const stay = (reason) => to(level, 'stay', reason);
  const lower = byReps ? Math.max(1, level - 2) : level - step;
  const canLower = lower > 0 && lower < level;
  const up = (reason) => {
    if (byReps && level >= MOST_REPS) return stay(`${MOST_REPS} חזרות זה מספיק. אפשר להאט את התנועה או להוסיף משקל.`);
    return to(byReps ? level + 1 : level + step, 'up', reason);
  };

  if (last.feel === 'pain') {
    const advice = 'בפעם הקודמת כאב. עדיף קל יותר או לדלג, ולשאול בפיזיותרפיה.';
    return canLower ? to(lower, 'down', advice) : stay(advice);
  }
  if (!isFull(last)) {
    if (isSame && !isFull(before)) {
      const reason = `פעמיים לא יצאו כל החזרות ב-${text}.`;
      return canLower ? to(lower, 'down', `${reason} יורדים קצת.`) : stay(reason);
    }
    return stay('בפעם הקודמת לא יצאו כל החזרות. נשארים.');
  }
  if (last.feel === 'hard') return stay('בפעם הקודמת היה קשה. נשארים.');
  if (last.feel === 'easy') return up(`${text} היה קל וסיימת הכול. עולים.`);
  if (isSame && isFull(before) && !['hard', 'pain'].includes(before.feel)) return up(`בפעמיים האחרונות סיימת הכול ב-${text}. עולים.`);
  return stay('עוד פעם אחת כזו, ואפשר לעלות.');
}
