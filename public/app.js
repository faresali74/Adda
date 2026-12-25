import { volume, records, weeklyCount, trend } from './analytics.js?v=4';
import { loadNotebook, persist, recoveryCopy, parseBackup, originalData, repairNotebook } from './storage.js?v=4';
import {
  cleanName, completedSets, exerciseKey, newId, newPlanExercise, newSet,
  planIssue, previousSets, readInteger, readWeight, restoreState, sessionExercise,
} from './workout-data.js?v=4';

const $ = (id) => document.getElementById(id);

const dateFormat = new Intl.DateTimeFormat('ar-EG', { dateStyle: 'full' });
const numberFormat = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 6 });
const views = [...document.querySelectorAll('.view')];
const navLinks = [...document.querySelectorAll('[data-view]')];

let saveNumber = 0;
let storageReadFailed = false;
let unsaved = false;
let state = await loadState();
let installPrompt;
let installed = false;

async function loadState() {
  try {
    return await loadNotebook();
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

async function saveState(next = state, draftChanged = false, checkpoint = false) {
  if (storageReadFailed) return false;
  const previouslyUnsaved = unsaved;
  const ticket = ++saveNumber;
  const current = next.current && { ...next.current, sets: completedSets(next.current.exercises) };
  const payload = { ...next, current };
  setUnsaved(true);
  if (!draftChanged) $('app').inert = true;
  try {
    await persist(payload, checkpoint);
    if (ticket !== saveNumber) return true;
    state = payload;
    setUnsaved(false);
    $('storage-error').hidden = true;
    $('save-status').textContent = 'محفوظ على الجهاز';
    return true;
  } catch (error) {
    if (ticket === saveNumber) {
      showStorageError(error.message === 'conflict'
        ? 'في تغييرات من نافذة تانية. نزّل نسخة من تعديلاتك قبل إعادة التحميل.'
        : 'تعذّر الحفظ. نزّل نسخة احتياطية من الإعدادات قبل الخروج.');
      $('save-status').textContent = 'تعذّر الحفظ';
      if (!draftChanged && !previouslyUnsaved) setUnsaved(false);
    }
    return false;
  } finally {
    if (!draftChanged) $('app').inert = false;
  }
}

$('export').onclick = () => {
  const data = { ...state, current: state.current && { ...state.current, sets: completedSets(state.current.exercises) } };
  const text = storageReadFailed ? originalData()
    : JSON.stringify({ format: '3ADDA', version: 1, data }, null, 2);
  if (!text) return;
  const link = element('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.download = '3ADDA-' + Date.now() + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
};

async function restoreCopy(data) {
  if (!data) {
    $('backup-message').textContent = 'مفيش نسخة للاسترجاع لسه.';
    return;
  }
  const message = 'استبدال بياناتك بالنسخة دي؟ فيها ' + number(data.plans.length) +
    ' أيام و' + number(data.history.length) + ' جلسات محفوظة. هنحتفظ بنسخة من البيانات الحالية.';
  if (!confirm(message)) return;
  if (storageReadFailed) {
    try {
      await repairNotebook(data);
      location.reload();
    } catch {
      $('backup-message').textContent = 'تعذّر استرجاع السجل. راجع مساحة التخزين وصلاحيات المتصفح.';
    }
    return;
  }
  if (await saveState(data, false, true)) {
    $('backup-message').textContent = 'تم الاسترجاع.';
    $('free-exercise-form').reset();
  }
}

$('import').onclick = () => $('backup-file').click();
$('backup-file').onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  try {
    await restoreCopy(parseBackup(await file.text()));
  } catch {
    $('backup-message').textContent = 'ملف النسخة غير صالح.';
  }
};
$('recover').onclick = async () => {
  try {
    const data = await recoveryCopy();
    await restoreCopy(data && restoreState(data));
  } catch {
    $('backup-message').textContent = 'تعذّر قراءة نسخة الاسترجاع.';
  }
};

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

let routineFilter = '';

function routineName(day) {
  return day.routine?.trim() || 'خطتي';
}

function renderHome() {
  const routines = [...new Set(state.plans.map(routineName))];
  if (!routines.includes(routineFilter) || routines.length < 2) routineFilter = '';
  $('routines').hidden = routines.length < 2;
  $('routines').replaceChildren(...['', ...routines].map(name => {
    const choice = button(name || 'الكل', 'choice', () => {
      routineFilter = name;
      renderHome();
    });
    choice.setAttribute('aria-pressed', String(name === routineFilter));
    return choice;
  }));
  $('today-date').textContent = dateFormat.format(new Date());
  $('no-days').hidden = state.plans.length > 0;
  const free = freeDraft();
  const detached = allDrafts().filter((draft) =>
    draft !== free && !state.plans.some((day) => day.id === draft.dayId)
  );
  $('home-days').replaceChildren(
    ...state.plans.filter(day => !routineFilter || routineName(day) === routineFilter || draftForDay(day.id)).map((day) => dayCard(day, draftForDay(day.id))),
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
  const open = button('', 'day-open', () => {
    if (day) location.hash = 'preview/' + day.id;
    else openDraft(draft);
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

  return card;
}

async function openDraft(draft) {
  const previous = state.current;
  if (previous?.id === draft.id) {
    location.hash = 'workout';
    return;
  }
  const drafts = state.drafts.filter((saved) => saved.id !== draft.id);
  if (previous) drafts.push({ ...previous, sets: completedSets(previous.exercises) });
  if (!await saveState({ ...state, current: draft, drafts })) return;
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

$('free-workout').addEventListener('click', () => { location.hash = 'preview'; });

function renderPreview(day) {
  const draft = day ? draftForDay(day.id) : freeDraft();
  const exercises = draft?.exercises ?? day?.exercises ?? [];
  $('preview-title').textContent = draft?.dayName ?? (day ? dayName(day) : 'تمرين حر');
  $('preview-edit').hidden = !day;
  if (day) $('preview-edit').href = planLink(day);
  const list = $('preview-exercises');
  list.replaceChildren();
  for (const exercise of exercises) {
    const card = element('article', 'panel');
    const name = exerciseLabel(exercise.name, exercise.variation) || 'تمرين بدون اسم';
    card.append(element('h2', '', name));
    const count = draft ? exercise.sets.length : readInteger(exercise.setCount);
    const target = element('p', 'muted', count ? number(count) + ' مجموعات' : 'بدون مجموعات');
    if (exercise.repMin && exercise.repMax) {
      const range = element('bdi', '', exercise.repMin + '–' + exercise.repMax);
      range.dir = 'ltr';
      target.append(' × ', range, ' عدات');
    }
    card.append(target);
    if (exercise.pair) card.append(element('p', 'active-note', 'سوبر سِت · ' + exercise.pair));
    if (exercise.notes) card.append(element('p', 'muted', exercise.notes));
    list.append(card);
  }
  if (!exercises.length) list.append(element('p', 'panel muted', 'تقدر تضيف التمارين أثناء الجلسة.'));
  const issue = !draft && exercises.map(planIssue).find(Boolean);
  $('preview-error').textContent = issue || '';
  $('preview-error').hidden = !issue;
  const start = $('start-workout');
  start.textContent = draft ? 'كمّل التمرينة' : 'ابدأ التمرينة';
  start.disabled = Boolean(issue);
  start.onclick = () => {
    start.disabled = true;
    openDraft(draft ?? newWorkout(day)).finally(() => { start.disabled = Boolean(issue); });
  };
}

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
  const options = element('details', 'advanced');
  options.append(element('summary', '', 'الراحة والملاحظات والسوبر سِت'));
  for (const [key, label] of [['rest', 'الراحة بالثواني'], ['notes', 'ملاحظات'], ['pair', 'سوبر سِت · استخدم نفس الاسم للتمرينين']]) {
    const input = element('input');
    input.value = exercise[key] ?? (key === 'rest' ? '90' : '');
    input.maxLength = key === 'rest' ? 4 : 180;
    if (key === 'rest') input.inputMode = 'numeric';
    input.oninput = () => {
      exercise[key] = input.value;
      saveState(state, true);
    };
    options.append(labeledField(label, key + '-' + exercise.id, input));
  }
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
    day.exercises.splice(index, 1);
    day.exercises.splice(other, 0, exercise);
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
    saveState(state, true, true);
    renderPlan();
    $('add-plan-exercise').focus({ preventScroll: true });
    announce('اتحذف التمرين من الخطة.');
  });
  remove.setAttribute('aria-label', 'حذف التمرين');
  const grip = button('☰', 'button secondary icon-button drag-handle', () => {});
  grip.setAttribute('aria-label', 'اسحب لترتيب التمرين');
  grip.onpointerdown = event => {
    grip.setPointerCapture(event.pointerId);
    let target = index;
    const cards = [...$('plan-exercises').children];
    function clear() {
      cards.forEach(item => item.classList.remove('drop-target'));
      grip.onpointermove = grip.onpointerup = grip.onpointercancel = null;
    }
    grip.onpointermove = pointer => {
      if (pointer.clientY < 70) window.scrollBy(0, -15);
      if (pointer.clientY > innerHeight - 70) window.scrollBy(0, 15);
      const hovered = document.elementFromPoint(pointer.clientX, pointer.clientY)?.closest('.plan-card');
      if (!hovered || !cards.includes(hovered)) return;
      target = cards.indexOf(hovered);
      cards.forEach(item => item.classList.toggle('drop-target', item === hovered));
    };
    grip.onpointercancel = clear;
    grip.onpointerup = () => {
      clear();
      if (target !== index) move(target - index);
    };
  };
  actions.append(up, down, grip, remove);
  card.append(
    labeledField('اسم التمرين', 'name-' + exercise.id, name),
    labeledField('التنويعة أو الزاوية', 'variation-' + exercise.id, variation),
    range,
    options,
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
  $('routine').value = day.routine ?? '';
  $('routine-list').replaceChildren(...[...new Set(state.plans.map(routineName))].map(name => new Option(name, name)));
  $('day-name').value = day.name;
  $('plan-exercises').replaceChildren(...day.exercises.map((exercise, index) => planCard(day, exercise, index)));
}

$('day-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = $('new-day');
  const name = cleanName(input.value);
  if (!name) return input.focus();
  const day = { id: newId(), name, routine: routineFilter, exercises: [] };
  if (!await saveState({ ...state, plans: [...state.plans, day] })) return;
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

$('routine').oninput = event => {
  editingDay().routine = event.target.value;
  routineFilter = '';
  saveState(state, true);
};

$('duplicate').onclick = async () => {
  const copy = structuredClone(editingDay());
  copy.id = newId();
  copy.name = dayName(copy) + ' (نسخة)';
  for (const exercise of copy.exercises) exercise.id = newId();
  if (await saveState({ ...state, plans: [...state.plans, copy] })) location.hash = planLink(copy);
};

async function moveDay(offset) {
  const day = editingDay();
  const plans = [...state.plans];
  const index = plans.indexOf(day);
  const other = index + offset;
  if (index < 0 || other < 0 || other >= plans.length) return;
  [plans[index], plans[other]] = [plans[other], plans[index]];
  if (!await saveState({ ...state, plans })) return;
  renderPlan();
  const primary = $(offset < 0 ? 'move-day-up' : 'move-day-down');
  (primary.disabled ? $(offset < 0 ? 'move-day-down' : 'move-day-up') : primary).focus();
  announce('اتغيّر ترتيب اليوم.');
}

$('move-day-up').addEventListener('click', () => moveDay(-1));
$('move-day-down').addEventListener('click', () => moveDay(1));
$('delete-day').addEventListener('click', async () => {
  const day = editingDay();
  if (!day || !window.confirm('تحذف يوم «' + dayName(day) + '» من خطتك؟')) return;
  if (!await saveState({ ...state, plans: state.plans.filter((saved) => saved.id !== day.id) }, false, true)) return;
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

function workoutRow(exercise, set, index, redrawRows, addSet, prior) {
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

  const toggle = button('', 'button secondary', () => {
    advanced.close();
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
    setCompletion(!set.done);
    saveState(state, true);
  });

  function setCompletion(complete) {
    if (set.done === complete) return;
    set.done = complete;
    const current = state.current;
    if (set.done) {
      const partner = exercise.pair && current.exercises.find(item => item !== exercise &&
        item.pair === exercise.pair && item.sets[index] && !item.sets[index].done);
      current.restSet = set.id;
      current.restUntil = Date.now() + (partner ? 0 : exercise.restSeconds ?? 90) * 1000;
      navigator.vibrate?.(25);
    } else if (current.restSet === set.id) {
      current.restUntil = 0;
    }
    updateClock();
    paintCompletion();
    updateProgress();
    announce(set.done ? 'اتحسبت المجموعة.' : 'اتلغى احتساب المجموعة.');
  }

  function paintCompletion() {
    toggle.textContent = set.done ? 'إلغاء احتساب المجموعة' : 'احتساب المجموعة';
    row.classList.toggle('completed', set.done);
  }

  for (const [key, input] of Object.entries({ weight, reps })) {
    input.setAttribute('aria-describedby', validation.id);
    input.addEventListener('input', () => {
      set[key] = input.value;
      setCompletion(readWeight(set.weight) !== null && readInteger(set.reps) !== null);
      input.removeAttribute('aria-invalid');
      if (!row.querySelector('[aria-invalid="true"]')) validation.hidden = true;
      $('workout-error').hidden = true;
      saveState(state, true);
    });
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      if (key === 'weight') reps.focus();
      else reps.blur();
    });
  }

  const remove = button('حذف المجموعة', 'button danger-button', () => {
    advanced.close();
    exercise.sets.splice(index, 1);
    saveState(state, true, true);
    redrawRows();
    updateProgress();
    const neighbor = exercise.sets[index] ?? exercise.sets[index - 1];
    (neighbor ? $('options-' + neighbor.id) : addSet).focus({ preventScroll: true });
    announce('اتحذفت المجموعة.');
  });
  remove.setAttribute('aria-label', 'حذف ' + label);
  paintCompletion();
  const types = ['عادية', 'إحماء', 'دروب سِت'];
  const indexButton = button('', 'set-index', () => {
    advanced.showModal();
    indexButton.setAttribute('aria-expanded', 'true');
  });
  indexButton.id = 'options-' + set.id;
  indexButton.setAttribute('aria-haspopup', 'dialog');
  indexButton.setAttribute('aria-label', 'خيارات المجموعة ' + number(index + 1));
  const advanced = element('dialog', 'advanced-set');
  advanced.setAttribute('aria-label', label);
  advanced.append(element('h3', '', 'المجموعة ' + number(index + 1)));
  advanced.onclose = () => indexButton.setAttribute('aria-expanded', 'false');
  const type = element('select');
  types.forEach(name => type.add(new Option(name, name)));
  type.value = set.type || types[0];
  function paintType() {
    indexButton.textContent = number(index + 1) + (set.type === types[1] ? ' و' : set.type === types[2] ? ' د' : '');
  }
  paintType();
  type.onchange = () => {
    set.type = type.value;
    paintType();
    saveState(state, true);
  };
  advanced.append(labeledField('النوع', 'type-' + set.id, type));
  for (const key of ['RIR', 'RPE']) {
    const field = element('select');
    field.add(new Option('—', ''));
    for (let n = key === 'RIR' ? 0 : 1; n <= 10; n++) field.add(new Option(n, n));
    field.value = set[key] ?? '';
    field.onchange = () => {
      set[key] = field.value;
      saveState(state, true);
    };
    advanced.append(labeledField(key, key + '-' + set.id, field));
  }
  advanced.append(toggle, remove, button('إغلاق', 'button primary wide', () => advanced.close()));
  row.append(indexButton, weight, reps, validation, advanced);
  const tools = element('div', 'quick-tools');
  function fill(input, value) {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function copyEmpty(source) {
    for (const [key, field] of Object.entries({ weight, reps })) {
      if (field.value) continue;
      set[key] = String(source[key]);
      field.value = set[key];
      field.removeAttribute('aria-invalid');
    }
    validation.hidden = true;
    saveState(state, true);
  }

  function adjust(field, delta) {
    const value = field === weight ? readWeight(field.value) : readInteger(field.value);
    if (field.value && value === null) return;
    const result = Math.max(field === weight ? 0 : 1, (value ?? 0) + delta);
    fill(field, String(Number(result.toFixed(6))));
  }
  for (const [field, step] of [[weight, 2.5], [reps, 1]]) {
    const group = element('div', 'step-buttons');
    for (const delta of [-step, step]) {
      const control = button((delta > 0 ? '+' : '') + delta, 'button secondary', () => adjust(field, delta));
      control.setAttribute('aria-label', control.textContent + (field === weight ? ' كجم' : ' عدات'));
      group.append(control);
    }
    group.setAttribute('aria-label', field === weight ? 'تعديل الوزن' : 'تعديل العدات');
    tools.append(group);
  }
  const last = exercise.sets[index - 1];
  if (last) tools.append(button('نسخ الصف السابق', 'button secondary', () => {
    copyEmpty(last);
  }));
  tools.onpointerdown = event => event.preventDefault();
  row.append(tools);
  if (prior) {
    const reference = button('السابق · ' + formatSet(prior), 'prior-value', () => {
      copyEmpty(prior);
    });
    reference.setAttribute('aria-label', 'نسخ السابق للمجموعة ' + number(index + 1) + ' ' + formatSet(prior));
    row.append(reference);
  }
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

  if (exercise.notes) card.append(element('p', 'muted', exercise.notes));
  if (exercise.pair) card.append(element('p', 'active-note', 'سوبر سِت · ' + exercise.pair));
  const rows = element('div', 'exercise-rows');
  const add = button('＋ أضف مجموعة', 'button secondary add-set', () => {
    const set = newSet();
    exercise.sets.push(set);
    saveState(state, true);
    rows.append(workoutRow(exercise, set, exercise.sets.length - 1, redrawRows, add, previous[exercise.sets.length - 1]));
    updateProgress();
    $('weight-' + set.id).focus();
  });

  function redrawRows() {
    rows.replaceChildren(...exercise.sets.map((set, index) => workoutRow(exercise, set, index, redrawRows, add, previous[index])));
  }

  const previous = previousSets(state.history, exercise);
  if (previous.length) {
    const reference = element('div', 'previous');
    const values = element('p', 'muted', 'آخر تمرين');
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
  for (const title of ['مجموعة', 'الوزن (كجم)', 'العدّات']) columns.append(element('span', '', title));
  redrawRows();
  const fold = button('طي', 'button secondary fold', () => {
    const collapsed = card.classList.toggle('collapsed');
    fold.textContent = collapsed ? 'عرض' : 'طي';
    fold.setAttribute('aria-expanded', String(!collapsed));
  });
  fold.setAttribute('aria-expanded', 'true');
  title.append(fold);
  const table = element('div', 'set-table');
  table.append(columns, rows, add);
  card.append(table);
  return card;
}

function updateProgress() {
  const sets = state.current.exercises.flatMap(exercise => exercise.sets);
  $('session-progress').max = sets.length || 1;
  $('session-progress').value = sets.filter(set => set.done).length;
}

function renderExerciseJump() {
  updateProgress();
  const { exercises } = state.current;
  const jump = $('exercise-jump');
  jump.hidden = exercises.length < 2;
  jump.replaceChildren(...exercises.map((exercise) => button(exercise.name, 'choice', () => {
    $('exercise-' + exercise.id).focus();
  })));
}

function duration(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function updateClock() {
  if (!state.current || $('workout').hidden) return;
  const elapsed = Math.max(0, Math.floor((Date.now() - Date.parse(state.current.startedAt)) / 1000));
  $('elapsed').textContent = duration(elapsed);
  const rest = Math.ceil(((state.current.restUntil ?? 0) - Date.now()) / 1000);
  $('rest').hidden = rest <= 0;
  if (rest > 0) $('rest').textContent = 'راحة ' + duration(rest) + ' · تخطّي';
}

$('rest').onclick = () => {
  state.current.restUntil = 0;
  updateClock();
  saveState(state, true);
};
setInterval(updateClock, 1000);

function renderWorkout() {
  updateClock();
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
      empty.append(button('استخدم تمارين الخطة', 'button primary', async () => {
        if (state.current?.id !== current.id || state.current.exercises.length) return;
        const exercises = day.exercises.map(sessionExercise);
        if (await saveState({ ...state, current: { ...state.current, exercises } })) renderWorkout();
      }));
    }
    $('workout-exercises').append(empty);
  }
  renderExerciseJump();
}

$('free-exercise-form').addEventListener('submit', async (event) => {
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

async function finishWorkout() {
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
  if (!await saveState({ ...state, current: null, history })) return;
  $('free-exercise-form').reset();
  location.hash = hasEntries ? 'history' : 'today';
  announce(hasEntries ? 'اتحفظ التمرين في السجل.' : 'انتهى التمرين.');
}

$('finish-top').addEventListener('click', finishWorkout);
$('finish-workout').addEventListener('click', finishWorkout);

function historyCard(workout, index) {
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
        const status = [set.type, set.RIR && 'RIR ' + set.RIR, set.RPE && 'RPE ' + set.RPE,
          !set.done && 'غير مكتملة'].filter(Boolean).map(value => ' · ' + value).join('');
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
  const correct = button('تصحيح المجموعات', 'button secondary', () => {
    const updated = structuredClone(workout);
    const rows = updated.exercises
      ? updated.exercises.flatMap(exercise => exercise.sets.filter(set => set.done || set.weight || set.reps)
        .map(set => ({ name: exercise.name, set })))
      : updated.sets.map(set => ({ name: set.exercise, set }));
    const editor = element('form', 'stack');
    for (const { name, set } of rows) {
      const fields = element('div', 'correction');
      fields.append(element('strong', '', name));
      for (const key of ['weight', 'reps']) {
        const input = numericInput(set[key], key === 'weight' ? 'decimal' : 'numeric', 12);
        input.setAttribute('aria-label', key === 'weight' ? 'الوزن' : 'العدات');
        input.oninput = () => { set[key] = input.value; };
        fields.append(input);
      }
      editor.append(fields);
    }
    const submit = element('button', 'button primary', 'حفظ التصحيح');
    const error = element('p', 'field-error');
    editor.append(error, submit, button('إلغاء', 'button secondary', () => {
      editor.remove();
      list.hidden = correct.hidden = false;
    }));
    editor.onsubmit = async event => {
      event.preventDefault();
      for (const { set } of rows) {
        if (set.done === false) continue;
        const weight = readWeight(String(set.weight));
        const reps = readInteger(String(set.reps));
        if (weight === null || reps === null) {
          error.textContent = 'راجع الوزن والعدات.';
          return;
        }
        if (!updated.exercises) Object.assign(set, { weight, reps });
      }
      if (updated.exercises) updated.sets = completedSets(updated.exercises);
      const history = state.history.map(item => item === workout ? updated : item);
      if (await saveState({ ...state, history }, false, true)) renderHistory();
    };
    list.hidden = correct.hidden = true;
    card.append(editor);
  });
  const stats = element('p', 'muted', 'حجم التمرين · ' + number(volume(workout)) + ' كجم');
  card.append(summary, stats);
  if (index === 0) {
    const older = state.history.slice(1);
    const previous = older.find(item => workout.dayId && item.dayId === workout.dayId);
    if (previous) {
      const delta = volume(workout) - volume(previous);
      stats.append(' · الفرق عن آخر مرة ' + (delta > 0 ? '+' : '') + number(delta) + ' كجم');
    }
    const improved = records(workout, older);
    if (improved.length) card.append(element('p', 'active-note', 'رقم قياسي جديد · ' + improved.join('، ')));
    card.open = true;
  }
  card.append(list, correct);
  return card;
}

function renderHistory() {
  $('history-empty').hidden = state.history.length > 0;
  $('history-list').replaceChildren(...state.history.map(historyCard));
}

function renderMeasurements() {
  $('measurements').replaceChildren(...(state.measurements ?? []).map(item =>
    element('p', 'muted', dateFormat.format(new Date(item.date)) + ' · ' + number(item.weight) + ' كجم ' + item.notes)));
}

$('measure-form').onsubmit = async event => {
  event.preventDefault();
  const weight = readWeight($('body-weight').value);
  if (!weight) {
    $('body-weight').setCustomValidity('اكتب وزن أكبر من صفر');
    $('body-weight').reportValidity();
    return;
  }
  const entry = { date: new Date().toISOString(), weight, notes: $('body-notes').value };
  if (await saveState({ ...state, measurements: [entry, ...(state.measurements ?? [])] })) {
    event.target.reset();
    renderMeasurements();
  }
};
$('body-weight').oninput = event => event.target.setCustomValidity('');

function renderProgress() {
  const tracked = new Map();
  const now = new Date();
  const days = new Set(state.history.map(item => new Date(item.startedAt))
    .filter(date => date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth())
    .map(date => date.getDate()));
  $('frequency').textContent = number(weeklyCount(state.history)) + ' جلسات من السبت · ' +
    number(days.size) + ' أيام تمرين الشهر ده';
  const calendar = $('calendar');
  calendar.replaceChildren();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  for (const label of ['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج']) calendar.append(element('span', 'muted', label));
  for (let i = 0; i < (first.getDay() + 1) % 7; i++) calendar.append(element('span'));
  while (first.getMonth() === now.getMonth()) {
    const date = first.getDate();
    calendar.append(element('span', days.has(date) ? 'trained' : '', number(date)));
    first.setDate(date + 1);
  }
  renderMeasurements();
  for (const workout of state.history) {
    for (let index = workout.sets.length - 1; index >= 0; index--) {
      const set = workout.sets[index];
      const key = exerciseKey(set.exercise, set.variation);
      if (!tracked.has(key)) tracked.set(key, { latest: set, best: set.weight, sessions: new Map() });
      const entry = tracked.get(key);
      entry.best = Math.max(entry.best, set.weight);
      entry.sessions.set(workout, Math.max(entry.sessions.get(workout) ?? 0, set.weight));
    }
  }
  $('progress-empty').hidden = tracked.size > 0;
  $('progress-list').replaceChildren(...[...tracked.values()].map(({ latest, best, sessions }) => {
    const card = element('article', 'panel progress-item');
    const heading = element('div');
    heading.append(
      element('h2', 'progress-name', exerciseLabel(latest.exercise, latest.variation)),
      element('p', 'muted', 'آخر مجموعة · ' + formatSet(latest)),
    );
    const record = element('dl', 'progress-best');
    record.append(element('dt', 'muted', 'أعلى وزن'), element('dd', '', number(best) + ' كجم'));
    card.append(heading, record);
    if (sessions.size > 1) {
      card.append(element('p', 'muted trend-label', 'أعلى وزن في آخر ' + number(Math.min(8, sessions.size)) + ' جلسات · كجم'));
      card.append(trend([...sessions.values()]));
    }
    return card;
  }));
}

function showView(moveFocus) {
  const [requested, dayId, exerciseId] = location.hash.slice(1).split('/');
  const day = state.plans.find(item => item.id === dayId);
  const allowed = (requested !== 'workout' || state.current) && (requested !== 'preview' || !dayId || day);
  const active = (allowed && views.find((view) => view.id === requested)) || $('today');
  document.body.dataset.view = active.id;
  document.querySelector('.back-link').hidden = !['workout', 'preview', 'plan'].includes(active.id);
  for (const view of views) view.hidden = view !== active;
  for (const link of navLinks) {
    if (link.dataset.view === active.id) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const render = { today: renderHome, preview: () => renderPreview(day), plan: renderPlan, workout: renderWorkout, history: renderHistory, progress: renderProgress };
  render[active.id]?.();
  if (storageReadFailed && active.id !== 'settings') {
    location.replace('#settings');
    return;
  }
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
