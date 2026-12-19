import { useEffect, useState } from 'react';

// One shared user-profile popup for the whole site. Any component can open it
// with a user object or a user ID, plus optional context details.
let current = null;
const listeners = new Set();

function emit() {
  listeners.forEach((listener) => listener(current));
}

export function openUserProfile(payload) {
  current = { ...(payload || {}), nonce: Date.now() + Math.random() };
  emit();
}

export function closeUserProfile() {
  if (!current) return;
  current = null;
  emit();
}

export function useUserProfile() {
  const [snapshot, setSnapshot] = useState(current);
  useEffect(() => {
    listeners.add(setSnapshot);
    setSnapshot(current);
    return () => listeners.delete(setSnapshot);
  }, []);
  return snapshot;
}
