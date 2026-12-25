export function newId() {
  return crypto.getRandomValues(new Uint32Array(4)).join('-');
}

export function cleanName(text) {
  return text.trim().replace(/\s+/g, ' ');
}

export function exerciseKey(name, variation = '') {
  return JSON.stringify([cleanName(name).toLocaleLowerCase('ar'), cleanName(variation).toLocaleLowerCase('ar')]);
}

function normalizeNumber(value) {
  return value.trim().replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) % 16)).replace(/[٫,]/g, '.');
}

export function readInteger(value) {
  const text = normalizeNumber(value);
  const integer = Number(text);
  return /^\d+$/.test(text) && Number.isSafeInteger(integer) && integer > 0 ? integer : null;
}

export function readWeight(value) {
  const text = normalizeNumber(value);
  const weight = Number(text);
  return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) && Number.isFinite(weight) ? weight : null;
}

export function newSet() {
  return { id: newId(), weight: '', reps: '', done: false };
}

export function newPlanExercise() {
  return { id: newId(), name: '', variation: '', setCount: '3', repMin: '', repMax: '' };
}

export function planIssue(exercise) {
  if (exercise.rest && readWeight(exercise.rest) === null) return 'راجع مدة الراحة بالثواني.';
  if (!cleanName(exercise.name)) return 'اكتب اسم كل تمرين في اليوم.';
  const count = readInteger(exercise.setCount);
  if (count === null || count > 99) return 'اختار عدد مجموعات من ١ إلى ٩٩ لكل تمرين.';
  if (exercise.repMin.trim() || exercise.repMax.trim()) {
    const min = readInteger(exercise.repMin);
    const max = readInteger(exercise.repMax);
    if (min === null || max === null || max < min) return 'اكتب أقل وأعلى عدد للعدات بالترتيب، أو سيبهم فاضيين.';
  }
  return '';
}

export function sessionExercise(exercise) {
  return {
    id: newId(),
    planId: exercise.id ?? null,
    restSeconds: readWeight(exercise.rest || '90') ?? 90,
    pair: exercise.pair?.trim() || '',
    notes: exercise.notes || '',
    name: cleanName(exercise.name),
    variation: cleanName(exercise.variation),
    setCount: readInteger(exercise.setCount),
    repMin: readInteger(exercise.repMin),
    repMax: readInteger(exercise.repMax),
    sets: Array.from({ length: readInteger(exercise.setCount) ?? 1 }, newSet),
  };
}

export function completedSets(exercises) {
  return exercises.flatMap((exercise) => exercise.sets.flatMap((set) => {
    if (!set.done || set.type === 'إحماء') return [];
    const weight = readWeight(set.weight);
    const reps = readInteger(set.reps);
    if (weight === null || reps === null) return [];
    return [{ exercise: exercise.name, variation: exercise.variation, exerciseId: exercise.planId, weight, reps }];
  }));
}

export function previousSets(history, exercise) {
  const key = exerciseKey(exercise.name, exercise.variation);
  for (const workout of history) {
    if (workout.exercises) {
      const compatible = (prior) => exerciseKey('', prior.variation) === exerciseKey('', exercise.variation);
      const prior = workout.exercises.find((item) => exercise.planId !== null && item.planId === exercise.planId && compatible(item)) ??
        workout.exercises.find((item) => exerciseKey(item.name, item.variation) === key);
      const values = prior?.sets.map((set) => {
        const weight = readWeight(set.weight);
        const reps = readInteger(set.reps);
        return set.done && set.type !== 'إحماء' && weight !== null && reps !== null ? { weight, reps } : null;
      });
      if (values?.some(Boolean)) return values;
      continue;
    }
    const matching = workout.sets.filter((set) =>
      exerciseKey(set.exercise, set.variation) === key ||
      (exercise.planId !== null && set.exerciseId === exercise.planId &&
        exerciseKey('', set.variation) === exerciseKey('', exercise.variation))
    );
    if (matching.length) return matching;
  }
  return [];
}

function hasTextFields(value, fields) {
  return fields.every((field) => typeof value?.[field] === 'string');
}

function validWorkout(workout) {
  return typeof workout?.startedAt === 'string' && Number.isFinite(Date.parse(workout.startedAt)) &&
    Array.isArray(workout.sets) && workout.sets.every((set) =>
      typeof set?.exercise === 'string' && Number.isFinite(set.weight) && Number.isSafeInteger(set.reps) &&
        (set.variation === undefined || typeof set.variation === 'string')
    ) && (workout.exercises === undefined || (typeof workout.dayName === 'string' &&
      Array.isArray(workout.exercises) && workout.exercises.every((exercise) =>
        hasTextFields(exercise, ['id', 'name', 'variation']) && Array.isArray(exercise.sets) &&
          exercise.sets.every((set) => hasTextFields(set, ['id', 'weight', 'reps']) && typeof set.done === 'boolean')
      )));
}

function validPlan(day) {
  return (day?.routine === undefined || typeof day.routine === 'string') && hasTextFields(day, ['id', 'name']) && Array.isArray(day.exercises) && day.exercises.every((exercise) =>
    ['rest', 'notes', 'pair'].every(key => exercise?.[key] === undefined || typeof exercise[key] === 'string') &&
    hasTextFields(exercise, ['id', 'name', 'variation', 'setCount', 'repMin', 'repMax'])
  );
}

function restoreDraft(draft, plans) {
  const id = draft.id ?? newId();
  if (draft.exercises) {
    let dayId = draft.dayId;
    if (dayId === undefined) {
      // Previous drafts kept exercise IDs but did not record their parent day.
      const exerciseIds = new Set(draft.exercises.map((exercise) => exercise.planId));
      const matches = plans.filter((day) => day.exercises.some((exercise) => exerciseIds.has(exercise.id)));
      dayId = matches.length === 1 ? matches[0].id : null;
    }
    return { ...draft, id, dayId };
  }

  // Existing sessions stored finished sets in one list. Keep them complete on resume.
  const groups = new Map();
  for (const set of draft.sets) {
    const key = exerciseKey(set.exercise);
    if (!groups.has(key)) {
      groups.set(key, {
        id: newId(), planId: null, name: set.exercise, variation: '',
        setCount: null, repMin: null, repMax: null, sets: [],
      });
    }
    groups.get(key).sets.push({ id: newId(), weight: String(set.weight), reps: String(set.reps), done: true });
  }
  return { ...draft, id, dayId: null, dayName: 'تمرين جاري', exercises: [...groups.values()] };
}

export function restoreState(data) {
  if (!Array.isArray(data?.history) || !data.history.every(validWorkout) ||
      (data.current !== null && !validWorkout(data.current)) ||
      (data.plans !== undefined && (!Array.isArray(data.plans) || !data.plans.every(validPlan))) ||
      (data.drafts !== undefined && (!Array.isArray(data.drafts) || !data.drafts.every(validWorkout)))) {
    throw new Error('Invalid workout data');
  }
  if (data.measurements !== undefined && (!Array.isArray(data.measurements) ||
    !data.measurements.every(item => Number.isFinite(item?.weight) &&
      typeof item.notes === 'string' && Number.isFinite(Date.parse(item.date))))) {
    throw new Error('Invalid measurements');
  }
  const plans = data.plans ?? [];
  return {
    ...data,
    plans,
    current: data.current && restoreDraft(data.current, plans),
    drafts: (data.drafts ?? []).map((draft) => restoreDraft(draft, plans)),
  };
}
