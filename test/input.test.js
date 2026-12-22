// Gamepad and first-visit defaults on the real page (see support/page.js).
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, pad, PAD } from './support/page.js';
import { stickDirection } from '../src/input.js';
import { DIRS } from '../src/config.js';

let page;
beforeEach(async () => {
  pad.axes = [0, 0];
  page = await openGame();
  page.app.storage.markSeen('tutorial');
});

test('the stick follows the axis it leans on most', () => {
  assert.equal(stickDirection(0.95, -0.55), DIRS.RIGHT);
  assert.equal(stickDirection(-0.95, 0.55), DIRS.LEFT);
  assert.equal(stickDirection(0.55, -0.95), DIRS.UP);
  assert.equal(stickDirection(0.2, 0.8), DIRS.DOWN);
  assert.equal(stickDirection(0.4, -0.4), null, 'dead zone');
});

test('gamepad only: from the opening menu to a running game', () => {
  const { game, menu } = page;
  document.activeElement = document.body;
  page.press(PAD.DOWN);
  assert.equal(document.activeElement.id, 'btnGameMode');
  page.press(PAD.A);
  assert.equal(menu.view, 'setup');
  page.press(PAD.B);
  assert.equal(menu.view, 'home', 'B goes back');
  page.press(PAD.A);
  page.$('btnPlay').focus();
  page.press(PAD.A);
  assert.equal(game.screen, 'game');
});

test('gamepad: left/right change the focused option and slider', () => {
  const { app, menu, $ } = page;
  menu.showView('setup', { focus: false });
  $('diffPicker').querySelector('[aria-checked="true"]').focus();
  page.press(PAD.RIGHT);
  assert.equal(app.settings.difficulty, 'hard');
  app.update({ difficulty: 'custom' });
  $('customSpeed').focus();
  page.press(PAD.LEFT);
  assert.equal(app.settings.customSpeed, 95);
});

test('gamepad: Settings opened from the pause menu can be used and closed, and the game stays paused', () => {
  const { game, $ } = page;
  game.startNewGame();
  page.play();
  page.press(PAD.START);
  assert.equal(game.state, 'PAUSED');
  $('btnSettingsPause').focus();
  page.press(PAD.A);
  const dialog = $('settingsDialog');
  assert.ok(dialog.open);
  for (let i = 0; i < 4; i++) page.press(PAD.DOWN);
  assert.ok(dialog.contains(document.activeElement), 'focus stays inside');
  page.press(PAD.B);
  assert.equal(dialog.open, false);
  assert.equal(game.state, 'PAUSED');
  page.press(PAD.B);
  assert.equal(game.state, 'READY', 'B on the pause menu itself resumes');
});

test('gamepad: every control in every dialog can be reached', () => {
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.querySelectorAll('details').forEach((d) => (d.open = true));
    dialog.showModal();
    const expected = dialog.querySelectorAll('button, input, summary, a[href]').filter((el) => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length);
    const reached = new Set();
    for (let i = 0; i <= expected.length; i++) { page.press(PAD.DOWN); reached.add(document.activeElement); }
    assert.deepEqual(expected.filter((el) => !reached.has(el)).map((el) => el.id), [], dialog.id);
    dialog.close();
  }
});

test('first visit: browser language, and the D-pad only where there is a touch screen', async () => {
  const pc = await openGame({ languages: ['pt-BR', 'en'] });
  assert.deepEqual([pc.app.settings.lang, pc.app.settings.dpad], ['pt', 'off']);
  assert.equal(pc.$('btnGameMode').textContent.trim(), 'MODO DE JOGO');
  const phone = await openGame({ languages: ['es-MX'], touch: true });
  assert.deepEqual([phone.app.settings.lang, phone.app.settings.dpad], ['es', 'on']);
});
