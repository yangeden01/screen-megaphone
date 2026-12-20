// 檢查從日月記得帶進來的文字。執行：node --experimental-strip-types scripts/verify-guest-text.ts
import assert from 'node:assert/strict';
import { guestBanner } from '../src/utils/guestText.ts';

const own = { text: '自己的字', direction: 'static', isMirrored: true } as any;
assert.equal(guestBanner('', own), null);
assert.equal(guestBanner(null, own), null);
assert.equal(guestBanner(' \n ', own), null);
assert.deepEqual(guestBanner('接機\n王小明', own), { text: '接機 王小明', isMirrored: false, direction: 'static' });
assert.equal(guestBanner('這一段文字超過十二個字所以要捲動', own)?.direction, 'left');
assert.equal(own.text, '自己的字');
console.log('guest text: ok');
