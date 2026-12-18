import { useEffect, useState } from 'react';

let tasks = [];
let nextId = 1;
const listeners = new Set();

function emit() {
  const snapshot = tasks;
  listeners.forEach((listener) => listener(snapshot));
}

export function startLoading(label = 'Loading…') {
  const id = nextId++;
  tasks = [...tasks, { id, label }];
  emit();
  return id;
}

export function stopLoading(id) {
  tasks = tasks.filter((task) => task.id !== id);
  emit();
}

export async function trackLoading(label, work) {
  const id = startLoading(label);
  try {
    return await work();
  } finally {
    stopLoading(id);
  }
}

export function hasActiveUserLoad() {
  return tasks.length > 0;
}

export function useLoadingTasks() {
  const [snapshot, setSnapshot] = useState(tasks);
  useEffect(() => {
    listeners.add(setSnapshot);
    setSnapshot(tasks);
    return () => listeners.delete(setSnapshot);
  }, []);
  return snapshot;
}
