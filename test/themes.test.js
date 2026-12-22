import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { THEMES, THEME_IDS, DEFAULT_THEME, getTheme, stageLook, canvasFont, shade, rgba, turnHue, relativeLuminance } from '../src/themes.js';
import { PHASE_COUNT, GHOST_DEFS, stageIndexForLevel, loopForLevel } from '../src/config.js';
import { DICT } from '../src/i18n.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const HEX = /^#[0-9a-f]{6}$/i;
const WALL_STYLES = ['outline', 'block', 'soft', 'slab'];
const SLAB_PATTERNS = ['double', 'hatch', 'frame', 'groove', 'dots'];

test('the theme list and the theme table agree, and the default exists', () => {
  assert.deepEqual(Object.keys(THEMES), THEME_IDS);
  assert.ok(THEMES[DEFAULT_THEME]);
  assert.equal(getTheme('nope').id, DEFAULT_THEME);
  assert.equal(getTheme('__proto__').id, DEFAULT_THEME);
});

for (const theme of Object.values(THEMES)) {
  test(`theme ${theme.id}: one complete palette per stage`, () => {
    assert.equal(theme.stages.length, PHASE_COUNT);
    assert.ok(WALL_STYLES.includes(theme.walls.style), `unknown wall style ${theme.walls.style}`);
    for (const s of theme.stages) {
      assert.match(s.wall, HEX);
      assert.match(s.bg, HEX);
      if (theme.walls.style === 'soft') assert.match(s.core, HEX, 'soft walls need a core color');
      if (theme.walls.style === 'slab') assert.ok(SLAB_PATTERNS.includes(s.pattern), `unknown slab pattern ${s.pattern}`);
    }
    const looks = new Set(theme.stages.map((s) => `${s.wall}|${s.pattern || ''}`));
    assert.equal(looks.size, PHASE_COUNT, 'every stage looks different');
  });

  test(`theme ${theme.id}: sprites, ghosts, menu and cutscene colors`, () => {
    for (const key of ['pacman', 'pellet', 'power', 'scared', 'scaredFace', 'flash', 'flashFace', 'pupil', 'door']) {
      assert.match(theme.skin[key], HEX, `skin.${key}`);
    }
    assert.ok(theme.skin.pelletSize > 0);
    for (const g of GHOST_DEFS) assert.match(theme.ghosts[g.name], HEX, g.name);
    assert.ok(theme.menu.star);
    assert.ok(['stars', 'maze', 'bubbles', 'dots'].includes(theme.menu.style), `menu style ${theme.menu.style}`);
    if (theme.menu.style === 'bubbles') assert.ok(theme.menu.colors.every((c) => HEX.test(c)));
    if (theme.menu.style === 'stars') assert.ok(theme.menu.grid);
    if (theme.menu.style === 'maze') assert.ok(theme.menu.maze && theme.menu.dots);
    for (const key of ['bg', 'floor', 'title', 'accent']) assert.match(theme.cutscene[key], HEX, `cutscene.${key}`);
    assert.match(theme.chrome, HEX);
    assert.ok(theme.pixel >= 1);
  });

  test(`theme ${theme.id}: wired into the menu, the CSS and both languages`, () => {
    assert.match(read('index.html'), new RegExp(`data-theme-id="${theme.id}"`));
    assert.match(read('style.css'), new RegExp(`\\.swatch\\[data-sw='${theme.id}'\\]`));
    if (theme.id !== DEFAULT_THEME) assert.match(read('style.css'), new RegExp(`html\\[data-theme='${theme.id}'\\] \\{`));
    for (const lang of Object.keys(DICT)) {
      assert.ok(DICT[lang][`theme.${theme.id}`], `${lang}: theme.${theme.id}`);
      assert.ok(DICT[lang][`theme.${theme.id}.hint`], `${lang}: theme.${theme.id}.hint`);
    }
  });
}

test('every theme has its own menu background', () => {
  const styles = Object.values(THEMES).map((t) => t.menu.style);
  assert.equal(new Set(styles).size, styles.length);
});

test('stage looks wrap around in Endless and derive a glow color', () => {
  const t = THEMES.classic;
  assert.equal(stageLook(t, 0).wall, t.stages[0].wall);
  assert.equal(stageLook(t, PHASE_COUNT).wall, t.stages[0].wall);
  assert.equal(stageLook(t, 0).glow, 'rgba(33, 33, 222, 0.5)');
});

test('Endless repaints the mazes on every lap, and no two levels in a row look the same', () => {
  for (const theme of Object.values(THEMES)) {
    const look = (level) => {
      const s = stageLook(theme, stageIndexForLevel(level), loopForLevel(level));
      for (const key of ['wall', 'bg']) assert.match(s[key], HEX, `${theme.id} level ${level} ${key}`);
      return `${s.wall}|${s.pattern || ''}`;
    };
    for (let level = PHASE_COUNT + 1; level <= 40; level++) {
      assert.notEqual(look(level), look(level - 1), `${theme.id} level ${level}`);
      if (level > 2 * PHASE_COUNT) assert.notEqual(look(level), look(level - PHASE_COUNT), `${theme.id} level ${level}: same maze, last lap`);
    }
  }
});

test('repainted Endless walls are never harder to see than the darkest stage of the theme', () => {
  for (const theme of Object.values(THEMES)) {
    const dimmest = Math.min(...theme.stages.map((s) => relativeLuminance(s.wall)));
    for (let level = PHASE_COUNT + 1; level <= 400; level++) {
      const { wall } = stageLook(theme, stageIndexForLevel(level), loopForLevel(level));
      assert.match(wall, HEX);
      assert.ok(relativeLuminance(wall) >= dimmest, `${theme.id} level ${level}: ${wall}`);
    }
  }
});

test('color helpers', () => {
  assert.equal(turnHue('#ff0000', 120), '#00ff00');
  assert.equal(turnHue('#2121de', 360), '#2121de');
  assert.equal(turnHue('#ffffff', 65), '#ffffff');
  assert.equal(rgba('#ff8000', 0.25), 'rgba(255, 128, 0, 0.25)');
  assert.equal(shade('#808080', 0), '#808080');
  assert.equal(shade('#000000', 1), '#ffffff');
  assert.equal(shade('#ffffff', -1), '#000000');
  assert.equal(canvasFont(THEMES.classic, 8), '8px "Press Start 2P", monospace');
  assert.match(canvasFont(THEMES.minimal, 8), /^700 10px .*monospace$/);
});

test('the Minimal theme is black and white with a white Pac-Man', () => {
  const m = THEMES.minimal;
  assert.equal(m.skin.pacman, '#ffffff');
  for (const s of m.stages) {
    assert.equal(s.wall, '#ffffff');
    assert.equal(s.bg, '#000000');
  }
});

test('the old Modern theme is gone and falls back to the default', () => {
  assert.equal(THEMES.modern, undefined);
  assert.equal(getTheme('modern').id, DEFAULT_THEME);
});
