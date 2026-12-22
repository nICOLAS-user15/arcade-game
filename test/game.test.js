// The whole game, started from index.html on a minimal DOM (see support/page.js): saving a run, the
// high-score table, automatic pause and the fruit powers.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openGame } from './support/page.js';
import { FRUIT_EFFECTS, TILE, TILE_SIZE, PHASES, countPellets } from '../src/config.js';

let page;
beforeEach(async () => {
  page = await openGame();
  page.app.storage.markSeen('tutorial');
});

const board = (p = page, mode = 'campaign') => p.app.storage.board(mode, 'normal').map(({ name, score }) => [name, score]);
/** Plays with the ghosts locked away, so nothing interferes. */
const playAlone = () => {
  page.play();
  for (const g of page.game.ghosts) Object.assign(g, { state: 'IN_HOUSE', releaseTime: Infinity, x: 190, y: 210, step() {} });
};
const at = (col, row) => ({ x: (col + 0.5) * TILE_SIZE, y: (row + 0.5) * TILE_SIZE });

test('quitting from the pause menu puts the score on the table', () => {
  const { game, $ } = page;
  game.startNewGame();
  page.play();
  game.addScore(7770);
  game.pause();
  $('btnQuit').click();
  assert.equal($('initialsModal').hidden, false, 'asks for a name');
  page.unlock();
  page.key('Escape', document.body);
  assert.notEqual(game.state, 'PLAYING', 'Esc no longer resumes');
  $('initialsInput').value = 'Ana';
  $('btnInitialsSave').click();
  assert.equal(game.screen, 'menu');
  assert.deepEqual(board(), [['Ana', 7770]]);
});

test('restarting from the pause menu records the abandoned run under the last name used', () => {
  const { game, app, $ } = page;
  app.storage.write('player', { name: 'Ana' });
  game.startNewGame();
  page.play();
  game.addScore(500);
  game.pause();
  $('btnRestartPause').click();
  assert.deepEqual(board(), [['Ana', 500]]);
  assert.deepEqual([game.score, game.state], [0, 'READY']);
});

test('a run continues where it stopped, after closing the game, with one table entry in the end', async () => {
  const { game, $ } = page;
  game.startNewGame();
  game.loadLevel(2);
  page.play();
  playAlone();
  for (let i = 0; i < 400; i++) game.tick();
  game.lives = 2;
  game.addScore(3000);
  const { score, pelletsLeft } = game;
  assert.ok(pelletsLeft < game.pelletsTotal);
  game.pause();
  $('btnQuit').click();
  page.unlock();
  $('initialsInput').value = 'Ana';
  $('btnInitialsSave').click();
  assert.equal($('btnContinueRun').hidden, false);

  page = await openGame({ store: page.store });
  assert.equal(page.$('btnContinueRun').hidden, false, 'offered on the next visit');
  page.$('btnContinueRun').click();
  const g = page.game;
  assert.deepEqual([g.level, g.score, g.lives, g.pelletsLeft, g.state], [2, score, 2, pelletsLeft, 'READY']);
  assert.equal(countPellets(g.map), pelletsLeft);
  page.play();
  g.addScore(1000);
  g.lives = 1;
  g.killPacman();
  while (g.state === 'DYING') g.tick();
  assert.equal(g.state, 'GAMEOVER');
  assert.deepEqual(board(), [['Ana', score + 1000]], 'the first entry was updated');
  assert.equal(page.app.storage.loadRun(), null, 'nothing left to continue');
});

test('closing the page saves the run; during a death the life is already lost', () => {
  const { game, app } = page;
  game.startNewGame();
  page.play();
  game.addScore(100);
  window.fire({ type: 'pagehide' });
  assert.equal(app.storage.loadRun().lives, 3);
  game.killPacman();
  window.fire({ type: 'pagehide' });
  assert.equal(app.storage.loadRun().lives, 2);
  game.lives = 1;
  window.fire({ type: 'pagehide' });
  assert.equal(app.storage.loadRun(), null, 'the last death cannot be undone by reloading');
  assert.deepEqual(board(), [['---', 100]], 'but the score counts');
});

test('a cleared stage is saved as the start of the next one, bonus included', () => {
  const { game, app } = page;
  game.startNewGame();
  playAlone();
  game.addScore(2000);
  game.stageClear();
  assert.deepEqual([app.storage.loadRun().level, app.storage.loadRun().eaten], [2, '']);
  while (game.state === 'STAGE_CLEAR') game.tick();
  assert.equal(game.state, 'BRIEFING');
  assert.equal(app.storage.loadRun().score, 2500);
});

test('a new game asks for a second press before replacing the saved run', () => {
  const { game, menu, app } = page;
  game.startNewGame();
  page.play();
  game.addScore(100);
  game.saveRun();
  game.showMenu();
  menu.play();
  assert.equal(game.screen, 'menu');
  assert.ok(app.storage.loadRun());
  menu.play();
  assert.equal(game.screen, 'game');
  assert.equal(app.storage.loadRun(), null);
});

test('continuing into Endless after the last stage goes on from there, not from the first stage', () => {
  const { game, $ } = page;
  game.startNewGame();
  game.loadLevel(PHASES.length);
  playAlone();
  const { pacmanSpeed, ghostSpeed } = game.params;
  const wall = game.look.wall;
  game.victory();
  if (!$('initialsModal').hidden) { page.unlock(); $('btnInitialsSave').click(); }
  page.unlock();
  $('btnPrimary').click();
  assert.deepEqual([game.level, game.endless], [6, true]);
  assert.notEqual(game.phase.id, PHASES[0].id);
  assert.ok(game.params.pacmanSpeed > pacmanSpeed && game.params.ghostSpeed > ghostSpeed);
  assert.ok(game.pacman.speed > pacmanSpeed);
  assert.notEqual(game.look.wall, wall);
  assert.match($('stageName').textContent, /2/, 'the HUD shows the lap');
});

test('an Endless save keeps its pellets, unless it comes from before the mazes changed order', () => {
  const { game, app } = page;
  game.startNewGame();
  game.endless = true;
  game.loadLevel(7);
  playAlone();
  for (let i = 0; i < 200; i++) game.tick();
  assert.ok(game.pelletsLeft < game.pelletsTotal);
  game.saveRun();
  const { eaten } = app.storage.loadRun();
  assert.ok(eaten.includes('1'));
  const { maze, ...old } = app.storage.read('run');
  assert.equal(maze, game.phase.id);
  app.storage.write('run', old);
  const run = app.storage.loadRun();
  assert.deepEqual([run.level, run.score, run.eaten], [7, game.score, '']);
});

test('the game pauses when its window loses focus', () => {
  const { game } = page;
  game.startNewGame();
  page.play();
  window.fire({ type: 'blur' });
  assert.equal(game.state, 'PAUSED');
  game.resume();
  page.play();
  game.lives = 3;
  game.killPacman();
  window.fire({ type: 'blur' });
  while (game.state === 'DYING') game.tick();
  game.tick();
  assert.equal(game.state, 'PAUSED', 'a death finishes first');
});

test('the stage-clear flash stays under three per second', () => {
  const { game, app } = page;
  app.settings.reduceMotion = false;
  game.startNewGame();
  const alphas = [];
  const ctx = { set fillStyle(v) { alphas.push(Number(/, ([\d.]+)\)$/.exec(v)[1])); }, fillRect() {} };
  game.drawBanner = () => {};
  for (let ms = 0; ms < 3000; ms += 5) game.drawStageClear(ctx, ms);
  const peaks = alphas.filter((a, i) => a > alphas[i - 1] && a >= alphas[i + 1]).length;
  assert.ok(peaks > 0 && peaks / 3 < 3, `${peaks / 3} flashes per second`);
});

const eatFruit = (level) => {
  const { game } = page;
  game.startNewGame();
  game.loadLevel(level);
  game.startCountdown(1);
  playAlone();
  game.spawnFruit();
  Object.assign(game.pacman, { x: game.fruit.x, y: game.fruit.y });
  game.tick();
};

test('the first stage keeps the plain arcade cherry', () => {
  eatFruit(1);
  assert.equal(page.game.score, 100);
  assert.deepEqual(page.game.powers, { magnet: 0, shield: 0, speed: 0 });
});

test('magnet: pulls in pellets nearby but leaves power pellets, and can finish the stage', () => {
  eatFruit(2);
  const { game } = page;
  assert.ok(game.powers.magnet > 0);
  const [r, c] = [2, 2];
  assert.equal(game.map[r][c], TILE.POWER);
  Object.assign(game.pacman, at(c, r + 1), { dir: null, nextDir: null });
  const before = game.pelletsLeft;
  game.updatePowers();
  assert.ok(game.pelletsLeft < before);
  assert.equal(game.map[r][c], TILE.POWER);

  game.map = game.map.map((row) => row.map((tile) => (tile === TILE.PELLET || tile === TILE.POWER ? TILE.EMPTY : tile)));
  game.map[4][2] = TILE.PELLET;
  game.pelletsLeft = 1;
  Object.assign(game.pacman, at(2, 2));
  game.tick();
  assert.equal(game.state, 'STAGE_CLEAR');
});

test('shield: takes one hit, sends the ghost home without points, and the next hit after the grace kills', () => {
  eatFruit(3);
  const { game } = page;
  const [blinky] = game.ghosts;
  delete blinky.step;
  const { score } = game;
  const touch = () => { Object.assign(blinky, { state: 'CHASE', x: game.pacman.x, y: game.pacman.y }); game.tick(); };
  touch();
  assert.deepEqual([game.state, blinky.state, game.powers.shield], ['PLAYING', 'EATEN', 0]);
  assert.ok(game.score - score <= 10, 'at most the pellet under Pac-Man');
  touch();
  assert.equal(game.state, 'PLAYING', 'a moment to get away');
  blinky.state = 'EATEN';
  for (let i = 0; i < FRUIT_EFFECTS.shield.grace * 60 + 2; i++) { blinky.state = 'IN_HOUSE'; blinky.timer = 0; blinky.releaseTime = 99; game.tick(); }
  touch();
  assert.equal(game.state, 'DYING');
});

test('speed: faster while it lasts, back to normal after; powers end with a life', () => {
  eatFruit(4);
  const { game } = page;
  const p = game.pacman;
  assert.equal(p.speed, p.baseSpeed * FRUIT_EFFECTS.speed.factor);
  for (let i = 0; i < FRUIT_EFFECTS.speed.duration * 60 + 2; i++) game.updatePowers();
  assert.equal(p.speed, p.baseSpeed);

  eatFruit(5);
  assert.ok(Object.values(page.game.powers).every((left) => left > 0), 'the key gives all three');
  game.killPacman();
  while (game.state === 'DYING') game.tick();
  assert.deepEqual(game.powers, { magnet: 0, shield: 0, speed: 0 });
});

test('every stage runs and draws with every theme and power without errors', () => {
  const { game, app } = page;
  app.settings.reduceMotion = false;
  for (const theme of ['classic', 'retro', 'pastel', 'minimal']) {
    app.update({ theme });
    for (let level = 1; level <= PHASES.length * 2; level++) {
      game.startNewGame();
      game.loadLevel(level);
      game.startCountdown(1);
      page.play();
      game.powers = { magnet: 3, shield: 3, speed: 3 };
      for (let i = 0; i < 120; i++) { game.tick(); game.render(); }
    }
  }
});
