// Refresh only what changed: replace the records the server sent back, drop the ones it
// no longer returns (deleted), add new ones, and keep the same order as the full lists.

const timeOf = (value) => {
  const time = new Date(value || 0).getTime();
  return Number.isFinite(time) ? time : 0;
};

// /api/clients/ order: created_at, then id (oldest first).
export const compareClients = (a, b) => timeOf(a.created_at) - timeOf(b.created_at) || Number(a.id) - Number(b.id);

// /api/shoppings/ order: newest start_time first.
export const compareShoppings = (a, b) => timeOf(b.start_time) - timeOf(a.start_time);

export function mergeRecordsById(current, fresh, requestedIds, compare) {
  const requested = new Set((requestedIds || []).map(Number));
  const freshById = new Map((fresh || []).map((record) => [Number(record.id), record]));
  const kept = [];
  for (const record of current || []) {
    const id = Number(record.id);
    if (freshById.has(id)) {
      kept.push(freshById.get(id));
      freshById.delete(id);
    } else if (!requested.has(id)) {
      kept.push(record);
    }
  }
  const merged = [...kept, ...freshById.values()];
  return compare ? merged.sort(compare) : merged;
}

export function idsParam(ids) {
  return [...new Set((ids || []).map(Number).filter((id) => Number.isInteger(id) && id > 0))].join(',');
}
