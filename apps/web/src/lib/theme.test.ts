import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  contrastWithWhite,
  DEFAULT_PRIMARY,
  isHexColor,
  MIN_CONTRAST,
  THEME_KEYS,
  themeVariables,
} from './theme.ts';

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');

describe('màu chủ đạo', () => {
  it('màu mặc định hoặc màu sai dạng: không đè gì', () => {
    assert.deepEqual(themeVariables(DEFAULT_PRIMARY), {});
    assert.deepEqual(themeVariables('#EE4D2D'), {});
    assert.deepEqual(themeVariables('red'), {});
    assert.deepEqual(themeVariables('#fff;}body{display:none'), {});
  });

  it('màu khác: mọi giá trị là mã màu hợp lệ', () => {
    const vars = themeVariables('#1d4ed8');
    assert.equal(vars['--color-navy'], '#1d4ed8');
    assert.ok(Object.values(vars).every(isHexColor));
  });

  it('mọi biến bị đè đều có trong index.css, và mặc định khớp màu chính', () => {
    for (const key of THEME_KEYS) assert.ok(css.includes(`${key}:`), key);
    assert.ok(css.includes(`--color-navy: ${DEFAULT_PRIMARY};`));
  });

  it('tương phản: màu mặc định đạt, màu vàng nhạt không đạt', () => {
    assert.ok(contrastWithWhite(DEFAULT_PRIMARY) >= MIN_CONTRAST);
    assert.ok(contrastWithWhite('#ffe08a') < MIN_CONTRAST);
    assert.equal(Math.round(contrastWithWhite('#000000')), 21);
  });
});
