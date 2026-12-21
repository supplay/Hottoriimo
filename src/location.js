export const MAX_AGE = 3 * 60_000;

export function isLive(store, now) {
  const age = now - Date.parse(store?.updatedAt);
  return Boolean(store?.isOperating && age >= -60_000 && age < MAX_AGE &&
    Number.isFinite(store.lat) && Math.abs(store.lat) <= 90 &&
    Number.isFinite(store.lng) && Math.abs(store.lng) <= 180);
}

export function acceptStore(state, store, now) {
  if (Date.parse(store?.updatedAt) < Date.parse(state.store?.updatedAt)) return state;
  const history = isLive(state.store, now) && isLive(store, now)
    ? state.history.filter(h => now - h.timestamp < 60_000) : [];
  const last = history.at(-1);
  if (isLive(store, now) && (!last || Math.abs(last.lat - store.lat) >= 0.00001 ||
      Math.abs(last.lng - store.lng) >= 0.00001)) {
    history.push({ lat: store.lat, lng: store.lng, timestamp: Date.parse(store.updatedAt) });
  }
  return { store, history };
}
