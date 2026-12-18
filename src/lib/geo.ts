/** Regional-indicator flag emoji for an ISO 3166-1 alpha-2 code. */
export function flag(code: string): string {
  return /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '🌐';
}

let names: Intl.DisplayNames | null | undefined;
export function countryName(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return 'Unknown';
  if (names === undefined) {
    try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { names = null; }
  }
  try { return names?.of(code) ?? code; } catch { return code; }
}
