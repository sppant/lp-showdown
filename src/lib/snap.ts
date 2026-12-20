/** Round to a whole screen pixel instead of a whole world unit, so scrolling is smooth at any size. The stage is drawn at 2 to 6 screen pixels per unit. */
let pixelsPerUnit = 2;
export const setPixelScale = (s: number) => { pixelsPerUnit = Math.max(1, s); };
export const snap = (v: number) => Math.round(v * pixelsPerUnit) / pixelsPerUnit;
