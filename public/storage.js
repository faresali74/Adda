import { restoreState } from './workout-data.js?v=4';

export const legacyKey = '3adda:workouts:v1';
const db = new Dexie('3adda');
db.version(1).stores({ notebook: '' });
let revision;
let unreadableRecord;
let queue = Promise.resolve();

export async function loadNotebook() {
  return db.transaction('rw', db.notebook, async () => {
    let record = await db.notebook.get('active');
    if (!record) {
      const original = localStorage.getItem(legacyKey);
      const data = original === null ? { current: null, history: [] } : JSON.parse(original);
      record = { revision: 0, data: restoreState(data) };
      await db.notebook.add(record, 'active');
    }
    revision = record.revision;
    try {
      return restoreState(record.data);
    } catch (error) {
      unreadableRecord = record;
      throw error;
    }
  });
}

export function persist(data, checkpoint) {
  const snapshot = structuredClone(data);
  const write = queue.then(() => db.transaction('rw', db.notebook, async () => {
    const previous = await db.notebook.get('active');
    if (!previous || previous.revision !== revision) throw new Error('conflict');
    if (checkpoint) await db.notebook.put(previous.data, 'recovery');
    await db.notebook.put({ revision: revision + 1, data: snapshot }, 'active');
  }));
  const result = write.then(() => { revision++; });
  queue = result.catch(() => {});
  return result;
}

export function recoveryCopy() {
  return db.notebook.get('recovery');
}

export function parseBackup(text) {
  const parsed = JSON.parse(text);
  if (parsed?.format !== undefined && (parsed.format !== '3ADDA' || parsed.version !== 1)) {
    throw new Error('Unsupported backup');
  }
  const data = restoreState(parsed?.format ? parsed.data : parsed);
  const drafts = [data.current, ...data.drafts].filter(Boolean);
  for (const group of [data.plans, drafts, ...data.plans.map(day => day.exercises),
    ...drafts.map(draft => draft.exercises), ...drafts.map(draft => draft.exercises.flatMap(item => item.sets))]) {
    const ids = group.map(item => item.id);
    if (new Set(ids).size !== ids.length || ids.some(id => typeof id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(id))) {
      throw new Error('Invalid identifiers');
    }
  }
  return data;
}

export function originalData() {
  return unreadableRecord ? JSON.stringify(unreadableRecord.data) : localStorage.getItem(legacyKey);
}

export async function repairNotebook(data) {
  await db.transaction('rw', db.notebook, async () => {
    const current = await db.notebook.get('active');
    if (current?.revision !== unreadableRecord?.revision) throw new Error('conflict');
    if (current) await db.notebook.put(current.data, 'unreadable');
    await db.notebook.put({ revision: 0, data }, 'active');
  });
  revision = 0;
  unreadableRecord = undefined;
}
