import {
  cleanName, completedSets, exerciseKey, newId, newPlanExercise, newSet,
  planIssue, previousSets, readInteger, readWeight, restoreState, sessionExercise,
} from './workout-data.js?v=3';

const $ = (id) => document.getElementById(id);
const storageKey = '3adda:workouts:v1';
const dateFormat = new Intl.DateTimeFormat('ar-EG', { dateStyle: 'full' });
const numberFormat = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 6 });
const views = [...document.querySelectorAll('.view')];
const navLinks = [...document.querySelectorAll('[data-view]')];

let storedValue;
let storageReadFailed = false;
let unsaved = false;
let state = loadState();
let installPrompt;
let installed = false;

function loadState() {
  try {
    storedValue = localStorage.getItem(storageKey);
    if (storedValue !== null) return restoreState(JSON.parse(storedValue));
  } catch {
    storageReadFailed = true;
    showStorageError('تعذّر فتح بياناتك. البيانات الأصلية لسه موجودة على الجهاز.');
  }
  return { current: null, drafts: [], history: [], plans: [] };
}

function showStorageError(message) {
  $('storage-error').textContent = message;
  $('storage-error').hidden = false;
}

function warnBeforeLeaving(event) {
  event.preventDefault();
  event.returnValue = '';
}

function setUnsaved(value) {
  if (value === unsaved) return;
  unsaved = value;
  if (value) window.addEventListener('beforeunload', warnBeforeLeaving);
  else window.removeEventListener('beforeunload', warnBeforeLeaving);
}

function saveState(next = state, draftChanged = false) {
  if (draftChanged) setUnsaved(true);
  if (storageReadFailed) return false;
  try {
    if (localStorage.getItem(storageKey) !== storedValue) {
      showStorageError('السجل اتغيّر في نافذة تانية. اقفلها وأعد تحميل الصفحة قبل ما تكمّل.');
      $('save-status').textContent = 'تعذّر الحفظ';
      return false;
    }
    // Keep the original current/history shape and store the full draft alongside it.
    const current = next.current && { ...next.current, sets: completedSets(next.current.exercises) };
    const payload = { ...next, current };
    const serialized = JSON.stringify(payload);
    localStorage.setItem(storageKey, serialized);
    storedValue = serialized;
    state = payload;
  } catch {
    showStorageError('تعذّر الحفظ على الجهاز. سيب الصفحة مفتوحة وحاول تاني.');
    $('save-status').textContent = 'تعذّر الحفظ';
    return false;
  }
  setUnsaved(false);
  $('storage-error').hidden = true;
  if ($('save-status').textContent !== 'محفوظ على الجهاز') $('save-status').textContent = 'محفوظ على الجهاز';
  return true;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, className, action) {
  const control = element('button', className, text);
  control.type = 'button';
  control.addEventListener('click', action);
  return control;
}

function labeledField(label, id, input) {
  const wrapper = element('div', 'field');
  const caption = element('label', '', label);
  input.id = id;
  caption.htmlFor = id;
  wrapper.append(caption, input);
  return wrapper;
}

function numericInput(value, mode, maxLength) {
  const input = element('input', 'numeric');
  input.type = 'text';
  input.dir = 'ltr';
  input.inputMode = mode;
  input.maxLength = maxLength;
  input.value = value;
  return input;
}

function announce(message) {
  $('announcement').textContent = message;
}

function number(value) {
  return numberFormat.format(value);
}

function dayName(day) {
  return cleanName(day.name) || 'يوم بدون اسم';
}

function editingDay() {
  const [, id] = location.hash.split('/');
  return id ? state.plans.find((day) => day.id === id) : state.plans[0];
}

function planLink(day, exerciseId) {
  return '#plan/' + day.id + (exerciseId ? '/' + exerciseId : '');
}

function allDrafts() {
  return state.current ? [state.current, ...state.drafts] : state.drafts;
}

function draftForDay(id) {
  return allDrafts().find((draft) => draft.dayId === id);
}

function freeDraft() {
  return allDrafts().find((draft) => draft.dayId === null && draft.dayName === 'تمرين حر');
}

function workoutSummary(workout) {
  const date = dateFormat.format(new Date(workout.startedAt));
  return [workout.dayName, date, number(workout.sets.length) + ' مجموعة مكتملة'].filter(Boolean).join(' · ');
}

function renderHome() {
  $('today-date').textContent = dateFormat.format(new Date());
  $('no-days').hidden = state.plans.length > 0;
  const free = freeDraft();
  const detached = allDrafts().filter((draft) =>
    draft !== free && !state.plans.some((day) => day.id === draft.dayId)
  );
  $('home-days').replaceChildren(
    ...state.plans.map((day) => dayCard(day, draftForDay(day.id))),
    ...detached.map((draft) => dayCard(null, draft)),
  );
  $('free-workout').textContent = free ? 'كمّل التمرين الحر' : 'تمرين حر';
  const previous = state.history[0];
  $('latest-workout').hidden = !previous;
  if (previous) $('latest-summary').textContent = workoutSummary(previous);
}

function dayCard(day, draft) {
  const card = element('article', 'panel day-card');
  const title = day ? dayName(day) : draft.dayName;
  const error = element('p', 'field-error day-error');
  error.hidden = true;
  error.setAttribute('role', 'alert');
  const open = button('', 'day-open', () => {
    const saved = day ? draftForDay(day.id) : draft;
    if (saved) {
      openDraft(saved);
      return;
    }
    const issue = day.exercises.map(planIssue).find(Boolean);
    if (issue) {
      error.textContent = issue;
      error.hidden = false;
      return;
    }
    openDraft(newWorkout(day));
  });
  const details = element('span', 'day-details');
  const name = element('strong', 'day-name');
  name.append(element('bdi', '', title));
  const caption = draft ? 'كمّل التمرين' : number(day.exercises.length) + ' تمارين';
  details.append(name, element('span', draft ? 'active-note' : 'muted', caption));
  const arrow = element('span', 'day-arrow', '←');
  arrow.setAttribute('aria-hidden', 'true');
  open.append(details, arrow);
  card.append(open);
  if (day) {
    const edit = element('a', 'button secondary', 'تعديل');
    edit.href = planLink(day);
    edit.setAttribute('aria-label', 'تعديل يوم ' + title);
    card.append(edit);
  }
  card.append(error);
  return card;
}

function openDraft(draft) {
  const previous = state.current;
  if (previous?.id === draft.id) {
    location.hash = 'workout';
    return;
  }
  const drafts = state.drafts.filter((saved) => saved.id !== draft.id);
  if (previous) drafts.push({ ...previous, sets: completedSets(previous.exercises) });
  if (!saveState({ ...state, current: draft, drafts })) return;
  $('free-exercise-form').reset();
  location.hash = 'workout';
}

function newWorkout(day) {
  return {
    id: newId(),
    dayId: day?.id ?? null,
    startedAt: new Date().toISOString(),
    dayName: day ? dayName(day) : 'تمرين حر',
    exercises: (day?.exercises ?? []).map(sessionExercise),
  };
}

$('free-workout').addEventListener('click', () => openDraft(freeDraft() ?? newWorkout()));

function planCard(day, exercise, index) {
  const card = element('article', 'panel plan-card');
  card.id = 'plan-exercise-' + exercise.id;
  card.tabIndex = -1;
  const name = element('input');
  name.value = exercise.name;
  name.maxLength = 80;
  name.dir = 'auto';
  name.required = true;
  const variation = element('input');
  variation.value = exercise.variation;
  variation.maxLength = 60;
  variation.dir = 'auto';
  const count = numericInput(exercise.setCount, 'numeric', 2);
  const min = numericInput(exercise.repMin, 'numeric', 5);
  const max = numericInput(exercise.repMax, 'numeric', 5);
  for (const [property, input] of Object.entries({ name, variation, setCount: count, repMin: min, repMax: max })) {
    input.addEventListener('input', () => {
      exercise[property] = input.value;
      saveState(state, true);
    });
  }

  const targets = element('div', 'target-fields');
  targets.append(
    labeledField('المجموعات', 'count-' + exercise.id, count),
    labeledField('أقل عدات', 'min-' + exercise.id, min),
    labeledField('أعلى عدات', 'max-' + exercise.id, max),
  );
  const range = element('fieldset', 'plan-targets');
  range.append(element('legend', '', 'العدات المستهدفة اختيارية'), targets);
  const actions = element('div', 'plan-actions');
  const move = (offset) => {
    const other = index + offset;
    [day.exercises[index], day.exercises[other]] = [day.exercises[other], day.exercises[index]];
    saveState(state, true);
    renderPlan();
    const focus = $(offset < 0 ? 'up-' + exercise.id : 'down-' + exercise.id);
    (focus.disabled ? $(offset < 0 ? 'down-' + exercise.id : 'up-' + exercise.id) : focus).focus({ preventScroll: true });
    announce('اتغيّر ترتيب التمرين.');
  };
  const up = button('↑', 'button secondary icon-button', () => move(-1));
  up.id = 'up-' + exercise.id;
  up.setAttribute('aria-label', 'حرّك التمرين لفوق');
  up.disabled = index === 0;
  const down = button('↓', 'button secondary icon-button', () => move(1));
  down.id = 'down-' + exercise.id;
  down.setAttribute('aria-label', 'حرّك التمرين لتحت');
  down.disabled = index === day.exercises.length - 1;
  const remove = button('حذف', 'button danger-button', () => {
    day.exercises.splice(index, 1);
    saveState(state, true);
    renderPlan();
    $('add-plan-exercise').focus({ preventScroll: true });
    announce('اتحذف التمرين من الخطة.');
  });
  remove.setAttribute('aria-label', 'حذف التمرين');
  actions.append(up, down, remove);
  card.append(
    labeledField('اسم التمرين', 'name-' + exercise.id, name),
    labeledField('التنويعة أو الزاوية', 'variation-' + exercise.id, variation),
    range,
    actions,
  );
  return card;
}

function renderPlan() {
  const day = editingDay();
  $('plan-title').textContent = day ? 'تعديل يوم التمرين' : 'إضافة يوم تمرين';
  $('day-form').hidden = Boolean(day);
  $('plan-editor').hidden = !day;
  if (!day) return;
  const index = state.plans.indexOf(day);
  $('move-day-up').disabled = index === 0;
  $('move-day-down').disabled = index === state.plans.length - 1;
  $('plan-note').hidden = !draftForDay(day.id);
  $('return-to-workout').hidden = state.current?.dayId !== day.id;
  $('day-name').value = day.name;
  $('plan-exercises').replaceChildren(...day.exercises.map((exercise, index) => planCard(day, exercise, index)));
}

$('day-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = $('new-day');
  const name = cleanName(input.value);
  if (!name) return input.focus();
  const day = { id: newId(), name, exercises: [] };
  if (!saveState({ ...state, plans: [...state.plans, day] })) return;
  event.target.reset();
  location.hash = planLink(day);
  announce('اتضاف يوم التمرين.');
});

$('day-name').addEventListener('input', (event) => {
  editingDay().name = event.target.value;
  saveState(state, true);
});

$('add-plan-exercise').addEventListener('click', () => {
  const day = editingDay();
  const exercise = newPlanExercise();
  day.exercises.push(exercise);
  saveState(state, true);
  renderPlan();
  $('name-' + exercise.id).focus();
});

function moveDay(offset) {
  const day = editingDay();
  const plans = [...state.plans];
  const index = plans.indexOf(day);
  const other = index + offset;
  if (index < 0 || other < 0 || other >= plans.length) return;
  [plans[index], plans[other]] = [plans[other], plans[index]];
  if (!saveState({ ...state, plans })) return;
  renderPlan();
  const primary = $(offset < 0 ? 'move-day-up' : 'move-day-down');
  (primary.disabled ? $(offset < 0 ? 'move-day-down' : 'move-day-up') : primary).focus();
  announce('اتغيّر ترتيب اليوم.');
}

$('move-day-up').addEventListener('click', () => moveDay(-1));
$('move-day-down').addEventListener('click', () => moveDay(1));
$('delete-day').addEventListener('click', () => {
  const day = editingDay();
  if (!day || !window.confirm('تحذف يوم «' + dayName(day) + '» من خطتك؟')) return;
  if (!saveState({ ...state, plans: state.plans.filter((saved) => saved.id !== day.id) })) return;
  location.hash = 'today';
  announce('اتحذف اليوم من الخطة.');
});

function exerciseLabel(name, variation) {
  return variation ? name + ' · ' + variation : name;
}

function formatSet(set) {
  return number(set.weight) + ' كجم × ' + number(set.reps);
}

function checkSetInput(input, valid) {
  if (valid) input.removeAttribute('aria-invalid');
  else input.setAttribute('aria-invalid', 'true');
}

function workoutRow(exercise, set, index, redrawRows, addSet) {
  const row = element('div', 'set-row');
  const label = exerciseLabel(exercise.name, exercise.variation) + '، مجموعة ' + number(index + 1);
  const weight = numericInput(set.weight, 'decimal', 12);
  weight.id = 'weight-' + set.id;
  weight.placeholder = '—';
  weight.enterKeyHint = 'next';
  weight.setAttribute('aria-label', 'الوزن، ' + label);
  const reps = numericInput(set.reps, 'numeric', 5);
  reps.id = 'reps-' + set.id;
  reps.placeholder = '—';
  reps.enterKeyHint = 'done';
  reps.setAttribute('aria-label', 'العدات، ' + label);
  const validation = element('p', 'field-error row-error', 'اكتب وزن وعدات صحيحة للمجموعة.');
  validation.id = 'error-' + set.id;
  validation.hidden = true;

  const done = button('', 'button completion icon-button', () => {
    if (!set.done) {
      const validWeight = readWeight(set.weight) !== null;
      const validReps = readInteger(set.reps) !== null;
      checkSetInput(weight, validWeight);
      checkSetInput(reps, validReps);
      if (!validWeight || !validReps) {
        validation.hidden = false;
        (validWeight ? reps : weight).focus();
        return;
      }
    }
    validation.hidden = true;
    set.done = !set.done;
    saveState(state, true);
    paintCompletion();
    announce(set.done ? 'المجموعة اكتملت.' : 'اتلغى إكمال المجموعة.');
  });
  done.setAttribute('aria-label', 'إكمال ' + label);

  function paintCompletion() {
    done.textContent = set.done ? '✓' : '○';
    done.setAttribute('aria-pressed', String(set.done));
    row.classList.toggle('completed', set.done);
  }

  for (const [key, input] of Object.entries({ weight, reps })) {
    input.setAttribute('aria-describedby', validation.id);
    input.addEventListener('input', () => {
      set[key] = input.value;
      input.removeAttribute('aria-invalid');
      if (!row.querySelector('[aria-invalid="true"]')) validation.hidden = true;
      $('workout-error').hidden = true;
      saveState(state, true);
    });
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      if (key === 'weight') reps.focus();
      else done.focus();
    });
  }

  const remove = button('×', 'button muted-button icon-button', () => {
    exercise.sets.splice(index, 1);
    saveState(state, true);
    redrawRows();
    const neighbor = exercise.sets[index] ?? exercise.sets[index - 1];
    (neighbor ? $('remove-' + neighbor.id) : addSet).focus({ preventScroll: true });
    announce('اتحذفت المجموعة.');
  });
  remove.id = 'remove-' + set.id;
  remove.setAttribute('aria-label', 'حذف ' + label);
  paintCompletion();
  row.append(element('span', 'set-index', number(index + 1)), weight, reps, done, remove, validation);
  return row;
}

function workoutCard(exercise, day) {
  const card = element('article', 'panel exercise-card');
  const heading = element('h2', '', exercise.name);
  heading.id = 'exercise-' + exercise.id;
  heading.tabIndex = -1;
  card.setAttribute('aria-labelledby', heading.id);
  const title = element('div', 'exercise-title');
  title.append(heading);
  if (day?.exercises.some((template) => template.id === exercise.planId)) {
    const edit = element('a', 'button secondary', 'تعديل');
    edit.href = planLink(day, exercise.planId);
    edit.setAttribute('aria-label', 'تعديل تمرين ' + exercise.name + ' في الخطة');
    title.append(edit);
  }
  card.append(title);
  if (exercise.variation) {
    const variation = element('p', 'muted');
    variation.append(element('bdi', '', exercise.variation));
    card.append(variation);
  }
  if (exercise.setCount !== null) {
    const target = element('p', 'target muted', 'الهدف · ' + number(exercise.setCount) + ' مجموعات');
    if (exercise.repMin !== null) {
      const reps = exercise.repMin === exercise.repMax
        ? number(exercise.repMin) : number(exercise.repMin) + '–' + number(exercise.repMax);
      const range = element('bdi', '', reps);
      range.dir = 'ltr';
      target.append(' × ', range, ' عدات');
    }
    card.append(target);
  }

  const rows = element('div', 'exercise-rows');
  const add = button('＋ أضف مجموعة', 'button secondary add-set', () => {
    const set = newSet();
    exercise.sets.push(set);
    saveState(state, true);
    rows.append(workoutRow(exercise, set, exercise.sets.length - 1, redrawRows, add));
    $('weight-' + set.id).focus();
  });

  function redrawRows() {
    rows.replaceChildren(...exercise.sets.map((set, index) => workoutRow(exercise, set, index, redrawRows, add)));
  }

  const previous = previousSets(state.history, exercise);
  if (previous.length) {
    const reference = element('div', 'previous');
    const values = element('p', 'muted', 'السابق · ' + previous.filter(Boolean).map(formatSet).join(' / '));
    const copy = button('انسخ السابق', 'button secondary copy-set', () => {
      let copied = false;
      exercise.sets.forEach((set, index) => {
        const prior = previous[index];
        if (!prior || set.done) return;
        for (const key of ['weight', 'reps']) {
          if (set[key].trim()) continue;
          set[key] = String(prior[key]);
          const input = $(key + '-' + set.id);
          input.value = set[key];
          input.removeAttribute('aria-invalid');
          copied = true;
        }
      });
      if (copied) {
        saveState(state, true);
        announce('اتنسخت القيم في الخانات الفاضية.');
      } else {
        announce('مفيش خانات فاضية لها قيم سابقة.');
      }
    });
    reference.append(values, copy);
    card.append(reference);
  }
  const columns = element('div', 'set-row column-labels');
  columns.setAttribute('aria-hidden', 'true');
  for (const title of ['#', 'الوزن كجم', 'العدات', 'تم', '']) columns.append(element('span', '', title));
  redrawRows();
  card.append(columns, rows, add);
  return card;
}

function renderExerciseJump() {
  const { exercises } = state.current;
  const jump = $('exercise-jump');
  jump.hidden = exercises.length < 2;
  jump.replaceChildren(...exercises.map((exercise) => button(exercise.name, 'choice', () => {
    $('exercise-' + exercise.id).focus();
  })));
}

function renderWorkout() {
  const current = state.current;
  const day = state.plans.find((day) => day.id === current.dayId);
  $('workout-title').textContent = current.dayName;
  $('edit-workout-plan').hidden = !day;
  if (day) $('edit-workout-plan').href = planLink(day);
  if (!unsaved) $('save-status').textContent = 'محفوظ على الجهاز';
  $('workout-error').hidden = true;
  $('workout-exercises').replaceChildren(...current.exercises.map((exercise) => workoutCard(exercise, day)));
  if (!current.exercises.length) {
    const empty = element('div', 'panel stack');
    empty.append(element('p', 'muted', 'ضيف أول تمرين عشان تبدأ تسجيل المجموعات.'));
    if (day?.exercises.length && !day.exercises.some(planIssue)) {
      empty.append(button('استخدم تمارين الخطة', 'button primary', () => {
        if (state.current?.id !== current.id || state.current.exercises.length) return;
        const exercises = day.exercises.map(sessionExercise);
        if (saveState({ ...state, current: { ...state.current, exercises } })) renderWorkout();
      }));
    }
    $('workout-exercises').append(empty);
  }
  renderExerciseJump();
}

$('free-exercise-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = $('free-exercise');
  const name = cleanName(input.value);
  if (!name) return input.focus();
  const exercise = sessionExercise({ name, variation: '', setCount: '', repMin: '', repMax: '' });
  const { exercises } = state.current;
  exercises.push(exercise);
  saveState(state, true);
  if (exercises.length === 1) $('workout-exercises').replaceChildren();
  $('workout-exercises').append(workoutCard(exercise));
  renderExerciseJump();
  event.target.reset();
  $('weight-' + exercise.sets[0].id).focus();
});

function finishWorkout() {
  const current = state.current;
  if (!current) return;
  for (const exercise of current.exercises) {
    for (const set of exercise.sets) {
      if (!set.done) continue;
      const validWeight = readWeight(set.weight) !== null;
      const validReps = readInteger(set.reps) !== null;
      if (validWeight && validReps) continue;
      const input = $((validWeight ? 'reps-' : 'weight-') + set.id);
      checkSetInput(input, false);
      const message = 'راجع الوزن والعدات في المجموعة المكتملة قبل الحفظ.';
      $('workout-error').textContent = message;
      $('workout-error').hidden = false;
      announce(message);
      input.focus();
      return;
    }
  }
  const hasEntries = current.exercises.some(({ sets }) => sets.some((set) => set.weight.trim() || set.reps.trim()));
  const workout = { ...current, finishedAt: new Date().toISOString(), sets: completedSets(current.exercises) };
  const history = hasEntries ? [workout, ...state.history] : state.history;
  if (!saveState({ ...state, current: null, history })) return;
  $('free-exercise-form').reset();
  location.hash = hasEntries ? 'history' : 'today';
  announce(hasEntries ? 'اتحفظ التمرين في السجل.' : 'انتهى التمرين.');
}

$('finish-top').addEventListener('click', finishWorkout);
$('finish-workout').addEventListener('click', finishWorkout);

function historyCard(workout) {
  const card = element('details', 'panel history-workout');
  const summary = element('summary', '', workout.dayName || dateFormat.format(new Date(workout.startedAt)));
  const date = workout.dayName ? dateFormat.format(new Date(workout.startedAt)) + ' · ' : '';
  summary.append(element('span', 'history-total muted', date + number(workout.sets.length) + ' مجموعة مكتملة'));
  const list = element('ul', 'set-list');
  if (workout.exercises) {
    for (const exercise of workout.exercises) {
      exercise.sets.forEach((set, index) => {
        if (!set.done && !set.weight.trim() && !set.reps.trim()) return;
        const line = element('li', 'history-set');
        const status = set.done ? '' : ' · غير مكتملة';
        line.append(
          element('strong', '', exerciseLabel(exercise.name, exercise.variation) + ' · ' + number(index + 1)),
          element('span', 'muted', (set.weight.trim() || '—') + ' كجم × ' + (set.reps.trim() || '—') + status),
        );
        list.append(line);
      });
    }
  } else {
    for (const set of workout.sets) {
      const line = element('li', 'history-set');
      line.append(element('strong', '', set.exercise), element('span', 'muted', formatSet(set)));
      list.append(line);
    }
  }
  card.append(summary, list);
  return card;
}

function renderHistory() {
  $('history-empty').hidden = state.history.length > 0;
  $('history-list').replaceChildren(...state.history.map(historyCard));
}

function renderProgress() {
  const tracked = new Map();
  for (const workout of state.history) {
    for (let index = workout.sets.length - 1; index >= 0; index--) {
      const set = workout.sets[index];
      const key = exerciseKey(set.exercise, set.variation);
      if (!tracked.has(key)) tracked.set(key, { latest: set, best: set.weight });
      const entry = tracked.get(key);
      entry.best = Math.max(entry.best, set.weight);
    }
  }
  $('progress-empty').hidden = tracked.size > 0;
  $('progress-list').replaceChildren(...[...tracked.values()].map(({ latest, best }) => {
    const card = element('article', 'panel progress-item');
    const heading = element('div');
    heading.append(
      element('h2', 'progress-name', exerciseLabel(latest.exercise, latest.variation)),
      element('p', 'muted', 'آخر مجموعة · ' + formatSet(latest)),
    );
    const record = element('dl', 'progress-best');
    record.append(element('dt', 'muted', 'أعلى وزن'), element('dd', '', number(best) + ' كجم'));
    card.append(heading, record);
    return card;
  }));
}

function showView(moveFocus) {
  const [requested, , exerciseId] = location.hash.slice(1).split('/');
  const allowed = requested !== 'workout' || state.current;
  const active = (allowed && views.find((view) => view.id === requested)) || $('today');
  document.body.dataset.view = active.id;
  document.querySelector('.back-link').hidden = active.id !== 'workout' && active.id !== 'plan';
  for (const view of views) view.hidden = view !== active;
  for (const link of navLinks) {
    if (link.dataset.view === active.id) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const render = { today: renderHome, plan: renderPlan, workout: renderWorkout, history: renderHistory, progress: renderProgress };
  render[active.id]?.();
  if (moveFocus) {
    const exercise = active.id === 'plan' && exerciseId && $('plan-exercise-' + exerciseId);
    (exercise || active.querySelector('h1')).focus();
  }
}


function showInstalled() {
  installed = true;
  installPrompt = undefined;
  $('install-app').hidden = true;
  $('install-help').textContent = 'عَدّة متثبّت على جهازك.';
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  $('install-app').hidden = false;
  $('install-help').textContent = 'ضيف عَدّة لشاشتك الرئيسية عشان تفتحه بسرعة.';
});

$('install-app').addEventListener('click', async () => {
  if (!installPrompt) return;
  const prompt = installPrompt;
  installPrompt = undefined;
  $('install-app').hidden = true;
  try {
    await prompt.prompt();
  } catch {
    announce('تعذّر فتح نافذة التثبيت.');
  }
  if (!installPrompt && !installed) {
    $('install-help').textContent = 'تقدر تثبّت عَدّة من قائمة المتصفح.';
  }
});

window.addEventListener('appinstalled', showInstalled);
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) showInstalled();

$('loading').hidden = true;
$('app').hidden = false;
showView(false);
window.addEventListener('hashchange', () => showView(true));
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((error) => console.warn('عَدّة: تعذّر تشغيل وضع عدم الاتصال.', error));
}
