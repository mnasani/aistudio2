const COMPARE_STORAGE_KEY = 'modana_compare_products_v1';
export const MAX_COMPARE_ITEMS = 4;

export function loadCompareIds(): number[] {
  try {
    const raw = JSON.parse(localStorage.getItem(COMPARE_STORAGE_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const unique: number[] = [];
    for (const item of raw) {
      const id = Number(item);
      if (Number.isInteger(id) && id > 0 && !unique.includes(id)) {
        unique.push(id);
      }
      if (unique.length >= MAX_COMPARE_ITEMS) break;
    }
    return unique;
  } catch {
    return [];
  }
}

export function saveCompareIds(ids: number[]): void {
  try {
    const sanitized = Array.from(new Set(ids.filter((n) => Number.isInteger(n) && n > 0))).slice(
      0,
      MAX_COMPARE_ITEMS
    );
    localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage errors
  }
}
