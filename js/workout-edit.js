// Changing what a workout was: something else, something more, or a day without one. No page code here.
// workout.others: things measured in minutes, { id, name, minutes, done }; a walk also has speed, incline and calories. One that came instead of the extra keeps it in "extra".
// workout.replaced: the workout that was there before, for the way back to the plan.
import { workoutOfPlan } from './calc.js';

export const OTHER_NAMES = ['ריקוד', 'הליכון', 'הליכה', 'אופניים', 'יוגה', 'גלישה', 'פילאטיס', 'שחייה', 'ריצה'];

// A walk, on the treadmill or not, also has a speed and the like
export const isWalking = ({ name }) => /^(הליכה|הליכון)/.test(name);
export const walkText = ({ minutes, speed, incline, calories }) =>
  [minutes && `${minutes} דקות`, speed && `${speed} קמ"ש`, incline && `שיפוע ${incline}`, calories && `${calories} קל׳`].filter(Boolean).join(' · ');

const EMPTY = { extra: null, extra_done: false, exercises: [], walk: null, yoga: null };

// Going back twice still ends at the plan
const replace = (day, next) => {
  const { replaced, ...before } = day.workout;
  const { makeup_minutes: made } = before;
  day.workout = { ...EMPTY, ...next, ...(made && { makeup_minutes: made }), replaced: replaced ?? before };
};

// instead: 'all' for the whole workout, 'extra' for the bicycle after it, or null for something more
export function addOther(day, other, instead) {
  const { name } = other;
  const { type } = day.workout;
  if (instead === 'all' || !type || type === 'rest') {
    replace(day, { type: 'other', title: name, others: [other] });
    return;
  }
  const { workout } = day;
  const isInstead = instead === 'extra' && workout.extra;
  const added = { ...other, ...(isInstead && { extra: workout.extra }) };
  if (isInstead) {
    workout.extra = null;
    workout.extra_done = false;
  }
  workout.others = [...(workout.others ?? []), added];
}

export function removeOther(day, id) {
  const { workout } = day;
  const other = workout.others.find((item) => item.id === id);
  workout.others = workout.others.filter((item) => item !== other);
  if (other.extra && !workout.extra) workout.extra = other.extra;
  if (workout.type !== 'other' || workout.others.length || workout.exercises.length) return;
  if (workout.replaced) backToPlan(day);
  else day.workout = { ...EMPTY, type: 'rest', title: 'מנוחה' };
}

export function backToPlan(day) {
  const { replaced, makeup_minutes: made } = day.workout;
  if (replaced) day.workout = { ...replaced, ...(made && { makeup_minutes: made }) };
}

// A strength workout of the plan, on a day that had something else
export const chooseWorkout = (day, workoutPlan, plan) => replace(day, workoutOfPlan(workoutPlan, { type: 'strength', ...plan }));

// The workout of a day that was missed, on another day. Nothing of it was done yet.
export function takeWorkout(day, workout) {
  const { replaced, skipped, makeup_minutes: made, ...rest } = structuredClone(workout);
  replace(day, {
    ...rest,
    extra_done: false,
    exercises: rest.exercises.filter((exercise) => !exercise.moved_to).map((exercise) => ({ ...exercise, done: false })),
    walk: rest.walk && { ...rest.walk, done: false },
    yoga: rest.yoga && { ...rest.yoga, done: false },
  });
}

export function removeExercise(list, id) {
  const index = list.findIndex((exercise) => exercise.exercise_id === id && !exercise.moved_to);
  if (index >= 0) list.splice(index, 1);
}

export function addExercise(list, exercise) {
  if (!list.some((item) => item.exercise_id === exercise.exercise_id && !item.moved_to)) list.push(exercise);
}

// change: a workout that was approved in the chat. Exercises that were already done stay ticked.
export function setWorkout(day, change) {
  const before = day.workout;
  const keepsExtra = change.type === 'strength' && before.type === 'strength';
  day.workout = {
    type: change.type,
    title: change.title,
    extra: keepsExtra ? before.extra : null,
    extra_done: keepsExtra ? before.extra_done : false,
    exercises: change.exercises.map((exercise) => {
      const existing = before.exercises?.find((item) => item.exercise_id === exercise.exercise_id);
      return { ...exercise, done: existing?.done ?? false, moved_from: existing?.moved_from ?? null };
    }),
    walk: change.type === 'walk' ? { planned: change.minutes, minutes: change.minutes, speed: null, incline: change.incline, calories: null, done: false } : null,
    yoga: change.type === 'yoga' ? { done: false } : null,
    ...(before.makeup_minutes && { makeup_minutes: before.makeup_minutes }),
    ...(before.others && { others: before.others }),
  };
}
