import { exerciseKey } from './workout-data.js?v=4';

export function volume(workout) {
  return workout.sets.reduce((sum, set) => sum + set.weight * set.reps, 0);
}

export function records(workout, older) {
  const best = new Map();
  for (const item of older) {
    for (const set of item.sets) {
      const key = exerciseKey(set.exercise, set.variation);
      best.set(key, Math.max(best.get(key) ?? 0, set.weight));
    }
  }
  const improved = new Set();
  for (const set of workout.sets) {
    const key = exerciseKey(set.exercise, set.variation);
    if (best.has(key) && set.weight > best.get(key)) improved.add(set.exercise);
  }
  return [...improved];
}

export function weeklyCount(history, now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (start.getDay() + 1) % 7);
  return history.filter(workout => {
    const date = new Date(workout.startedAt);
    return date >= start && date <= now;
  }).length;
}

export function trend(values) {
  const chart = document.createElement('div');
  chart.className = 'trend';
  const recent = values.slice(0, 8).reverse();
  const max = Math.max(1, ...recent);
  for (const weight of recent) {
    const bar = document.createElement('span');
    bar.style.height = Math.max(3, weight / max * 58) + 'px';
    bar.textContent = weight;
    chart.append(bar);
  }
  return chart;
}
