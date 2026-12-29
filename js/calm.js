// ページめくりを何より優先するための番人。裏の重い作業（画像にする・文字を読む・余白を調べる）は、
// 1つ始めるたびに hush() を待つ。指が触れている間と、触れてから少しの間は始めない
let last = -1e9, down = 0; const REST = 900;
export const touched = () => { last = performance.now(); };
export const held = v => { down = v; touched(); };
export const calm = () => !down && performance.now() - last > REST;
export async function hush() { while (!calm()) await new Promise(o => setTimeout(o, down ? 200 : Math.max(30, REST - (performance.now() - last) + 10))); }
