import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PHASES, PHASE_COUNT, COLS, ROWS, TILE, SPAWN, DIFFICULTIES, GHOST_DEFS,
  MIN_FRIGHT, ENDLESS_SPEED_UP, difficultyFor, FRUIT_EFFECTS, levelParams, phaseForLevel, stageIndexForLevel, loopForLevel, countPellets, isPacmanWalkable, portalDestination
} from '../src/config.js';

const VALID_TILES = new Set(Object.values(TILE));

test('there are five stages with unique ids', () => {
  assert.equal(PHASE_COUNT, 5);
  assert.equal(new Set(PHASES.map((p) => p.id)).size, 5);
});

for (const [i, phase] of PHASES.entries()) {
  test(`stage ${i + 1} (${phase.id}): map shape and tile values`, () => {
    assert.equal(phase.map.length, ROWS);
    for (const row of phase.map) {
      assert.equal(row.length, COLS);
      for (const tile of row) assert.ok(VALID_TILES.has(tile), `unexpected tile ${tile}`);
    }
  });

  test(`stage ${i + 1} (${phase.id}): outer frame is closed except tunnels`, () => {
    const { map } = phase;
    assert.ok(map[0].every((t) => t === TILE.WALL), 'top row must be walls');
    assert.ok(map[ROWS - 1].every((t) => t === TILE.WALL), 'bottom row must be walls');
    for (let r = 1; r < ROWS - 1; r++) {
      const left = map[r][0];
      const right = map[r][COLS - 1];
      const tunnel = left === TILE.EMPTY && right === TILE.EMPTY;
      const closed = (left === TILE.WALL || left === TILE.VOID) && (right === TILE.WALL || right === TILE.VOID);
      assert.ok(tunnel || closed, `row ${r}: tunnel ends must match (left=${left}, right=${right})`);
    }
  });

  test(`stage ${i + 1} (${phase.id}): declared tunnels match the map`, () => {
    for (const tn of phase.tunnels) {
      assert.equal(phase.map[tn.row][tn.leftCol], TILE.EMPTY);
      assert.equal(phase.map[tn.row][tn.rightCol], TILE.EMPTY);
    }
    const tunnelRows = phase.map.map((row, r) => (row[0] === TILE.EMPTY ? r : -1)).filter((r) => r >= 0);
    assert.deepEqual(tunnelRows, phase.tunnels.map((t) => t.row).sort((a, b) => a - b));
  });

  test(`stage ${i + 1} (${phase.id}): ghost house is intact`, () => {
    const { map } = phase;
    assert.equal(map[SPAWN.ghostHouse.row][SPAWN.ghostHouse.col], TILE.DOOR);
    for (const c of [8, 9, 10]) assert.equal(map[10][c], TILE.HOUSE);
    assert.ok(isPacmanWalkable(map, SPAWN.ghostExit.col, SPAWN.ghostExit.row), 'corridor above the door must be open');
    for (const g of GHOST_DEFS) {
      const t = map[g.startRow][g.startCol];
      assert.ok(t === TILE.HOUSE || t === TILE.EMPTY, `${g.name} starts on a valid tile`);
    }
  });

  test(`stage ${i + 1} (${phase.id}): portals are paired and consistent`, () => {
    const portalTiles = [];
    phase.map.forEach((row, r) => row.forEach((t, c) => t === TILE.PORTAL && portalTiles.push([c, r])));
    assert.equal(portalTiles.length, phase.portals.length * 2);
    for (const p of phase.portals) {
      assert.equal(phase.map[p.r1][p.c1], TILE.PORTAL);
      assert.equal(phase.map[p.r2][p.c2], TILE.PORTAL);
      assert.deepEqual(portalDestination(phase.portals, p.c1, p.r1), { col: p.c2, row: p.r2 });
      assert.deepEqual(portalDestination(phase.portals, p.c2, p.r2), { col: p.c1, row: p.r1 });
    }
  });

  test(`stage ${i + 1} (${phase.id}): every pellet is reachable from Pac-Man's spawn`, () => {
    const { map, portals } = phase;
    const key = (c, r) => r * COLS + c;
    const seen = new Set();
    const queue = [[SPAWN.pacman.col, SPAWN.pacman.row]];
    assert.ok(isPacmanWalkable(map, SPAWN.pacman.col, SPAWN.pacman.row), 'spawn must be walkable');
    seen.add(key(...queue[0]));
    while (queue.length) {
      const [c, r] = queue.shift();
      const next = [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]];
      const portal = map[r][c] === TILE.PORTAL ? portalDestination(portals, c, r) : null;
      if (portal) next.push([portal.col, portal.row]);
      for (let [nc, nr] of next) {
        if (nr < 0 || nr >= ROWS) continue;
        if (nc < 0) nc = COLS - 1; // side tunnels wrap
        else if (nc >= COLS) nc = 0;
        if (!isPacmanWalkable(map, nc, nr) || seen.has(key(nc, nr))) continue;
        seen.add(key(nc, nr));
        queue.push([nc, nr]);
      }
    }
    const unreachable = [];
    map.forEach((row, r) => row.forEach((t, c) => {
      if ((t === TILE.PELLET || t === TILE.POWER) && !seen.has(key(c, r))) unreachable.push(`(${c},${r})`);
    }));
    assert.deepEqual(unreachable, [], `unreachable pellets: ${unreachable.join(' ')}`);
  });

  test(`stage ${i + 1} (${phase.id}): has pellets, power pellets and sane timings`, () => {
    assert.ok(countPellets(phase.map) > 100);
    assert.ok(phase.map.flat().includes(TILE.POWER));
    assert.equal(phase.ghostReleases.length, GHOST_DEFS.length);
    assert.equal(phase.ghostReleases[0], 0);
    assert.deepEqual([...phase.ghostReleases].sort((a, b) => a - b), phase.ghostReleases);
  });
}

test('stages get progressively harder', () => {
  for (let i = 1; i < PHASES.length; i++) {
    assert.ok(PHASES[i].ghostSpeed > PHASES[i - 1].ghostSpeed, 'ghosts speed up');
    assert.ok(PHASES[i].frightenedDuration < PHASES[i - 1].frightenedDuration, 'power-ups get shorter');
    assert.ok(PHASES[i].fruit.points > PHASES[i - 1].fruit.points, 'fruit is worth more');
  }
});

test('level numbers map onto stages and loops', () => {
  assert.equal(phaseForLevel(1).id, PHASES[0].id);
  assert.equal(phaseForLevel(5).id, PHASES[4].id);
  assert.equal(phaseForLevel(6).id, PHASES[3].id);
  assert.equal(phaseForLevel(11).id, PHASES[3].id);
  assert.equal(loopForLevel(5), 0);
  assert.equal(loopForLevel(6), 1);
  assert.equal(loopForLevel(16), 3);
});

test('difficulty scales lives and speed in the expected direction', () => {
  const order = ['easy', 'normal', 'hard', 'hardcore'].map((id) => DIFFICULTIES[id]);
  assert.deepEqual(Object.keys(DIFFICULTIES), order.map((d) => d.id));
  const speed = (d) => levelParams(3, d).ghostSpeed;
  const fright = (d) => levelParams(3, d).frightenedDuration;
  const release = (d) => levelParams(3, d).ghostReleases[1];
  for (let i = 1; i < order.length; i++) {
    const [easier, harder] = [order[i - 1], order[i]];
    assert.ok(easier.lives > harder.lives, `${harder.id}: fewer lives`);
    assert.ok(speed(easier) < speed(harder), `${harder.id}: faster ghosts`);
    assert.ok(fright(easier) > fright(harder), `${harder.id}: shorter power-ups`);
    assert.ok(release(easier) > release(harder), `${harder.id}: ghosts leave the house sooner`);
  }
});

test('Hardcore: a single life and no extra life', () => {
  assert.equal(DIFFICULTIES.hardcore.lives, 1);
  assert.equal(DIFFICULTIES.hardcore.extraLife, false);
  for (const id of ['easy', 'normal', 'hard']) assert.equal(DIFFICULTIES[id].extraLife, true);
});

test('level 1 on Normal reproduces the stage values untouched', () => {
  const p = levelParams(1, DIFFICULTIES.normal);
  assert.equal(p.ghostSpeed, PHASES[0].ghostSpeed);
  assert.equal(p.pacmanSpeed, PHASES[0].pacmanSpeed);
  assert.equal(p.frightenedDuration, PHASES[0].frightenedDuration);
  assert.deepEqual(p.ghostReleases, PHASES[0].ghostReleases);
  assert.equal(p.fruitPoints, PHASES[0].fruit.points);
});

test('Endless: every lap is harder but stays bounded and playable', () => {
  for (const d of Object.values(DIFFICULTIES)) {
    let prev = levelParams(1, d);
    for (let level = 2; level <= 80; level++) {
      const cur = levelParams(level, d);
      const same = (level - 1) % PHASE_COUNT === 0 ? null : prev; // compare within a lap only
      if (same) assert.ok(cur.ghostSpeed >= same.ghostSpeed, `level ${level}: ghosts never slow down within a lap`);
      assert.ok(cur.frightenedDuration >= MIN_FRIGHT, 'power-ups never disappear');
      assert.ok(cur.pacmanSpeed <= PHASES[4].pacmanSpeed * ENDLESS_SPEED_UP, 'the speed-up is capped');
      assert.ok(cur.ghostReleases.every((t) => t >= 0 && Number.isFinite(t)));
      prev = cur;
    }
    // Same stage, later lap: strictly tougher
    assert.ok(levelParams(11, d).ghostSpeed > levelParams(1, d).ghostSpeed);
    assert.ok(levelParams(11, d).frightenedDuration < levelParams(1, d).frightenedDuration);
    assert.equal(levelParams(6, d).fruitPoints, phaseForLevel(6).fruit.points * 2);
  }
});

test('difficultyFor: presets pass through, custom is built from the sliders and clamped', async () => {
  const { difficultyFor, CUSTOM_LIMITS } = await import('../src/config.js');
  assert.equal(difficultyFor({ difficulty: 'hard' }), DIFFICULTIES.hard);
  assert.equal(difficultyFor({ difficulty: 'bogus' }), DIFFICULTIES.normal);
  const c = difficultyFor({ difficulty: 'custom', customLives: 4, customSpeed: 120 });
  assert.deepEqual([c.id, c.custom, c.lives, c.ghostSpeed], ['custom', true, 4, 1.2]);
  const low = difficultyFor({ difficulty: 'custom', customLives: 0, customSpeed: 5 });
  assert.equal(low.lives, CUSTOM_LIMITS.lives.min);
  assert.equal(low.speedPct, CUSTOM_LIMITS.speed.min);
});

test('ghosts never outrun Pac-Man, at any difficulty, stage or Endless lap', async () => {
  const { GHOST_SPEED_CAP, GHOST_SPEED_LATE_CAP, difficultyFor } = await import('../src/config.js');
  const all = [...Object.values(DIFFICULTIES), difficultyFor({ difficulty: 'custom', customLives: 3, customSpeed: 140 })];
  for (const d of all) {
    for (let level = 1; level <= 80; level++) {
      const p = levelParams(level, d);
      assert.ok(p.ghostSpeed <= p.pacmanSpeed * (level <= PHASE_COUNT ? GHOST_SPEED_CAP : GHOST_SPEED_LATE_CAP) + 1e-3,
        `${d.id} level ${level}: ghosts ${p.ghostSpeed} vs Pac-Man ${p.pacmanSpeed}`);
    }
  }
  // The cap is soft: harder difficulties stay strictly faster while below it (stage 4, first lap)...
  const speed = (id, level) => levelParams(level, DIFFICULTIES[id]).ghostSpeed;
  assert.ok(speed('easy', 4) < speed('normal', 4) && speed('normal', 4) < speed('hard', 4) && speed('hard', 4) < speed('hardcore', 4));
  // ...and deep into Endless they all converge on the cap: never slower, and the difficulty gap
  // comes from the other factors (power-up length, house releases, scatter breaks, lives)
  assert.ok(speed('easy', 25) <= speed('normal', 25) && speed('normal', 25) <= speed('hard', 25) && speed('hard', 25) <= speed('hardcore', 25));
  const late = (id) => levelParams(25, DIFFICULTIES[id]);
  assert.ok(late('normal').frightenedDuration > late('hardcore').frightenedDuration);
  assert.ok(late('normal').waves[0][0] > late('hardcore').waves[0][0]);
});

test('scatter/chase waves: arcade schedule, shorter on harder difficulties and later laps', async () => {
  const { ghostModeAt, BASE_WAVES } = await import('../src/config.js');
  const waves = levelParams(1, DIFFICULTIES.normal).waves;
  assert.deepEqual(waves, BASE_WAVES.map(([s, c]) => [s, c]), 'Normal level 1 uses the arcade timings');
  assert.equal(ghostModeAt(0, waves), 'scatter');
  assert.equal(ghostModeAt(6.9, waves), 'scatter');
  assert.equal(ghostModeAt(7.1, waves), 'chase');
  assert.equal(ghostModeAt(27.1, waves), 'scatter', 'second scatter after 7 + 20 s');
  assert.equal(ghostModeAt(10000, waves), 'chase', 'chase for good after the last wave');
  const scatter = (id, level = 1) => levelParams(level, DIFFICULTIES[id]).waves[0][0];
  assert.ok(scatter('easy') > scatter('normal') && scatter('normal') > scatter('hard') && scatter('hard') > scatter('hardcore'));
  assert.ok(scatter('normal', 6) < scatter('normal', 1), 'Endless laps shorten the breaks');
  assert.ok(scatter('hardcore', 80) > 0, 'never disappears entirely');
});

test('Endless speeds up from the last stage on: no level is slower, and each one is really harder', () => {
  for (const d of [...Object.values(DIFFICULTIES), difficultyFor({ difficulty: 'custom', customSpeed: 70 })]) {
    for (let level = PHASE_COUNT + 1; level <= 30; level++) {
      const [prev, cur] = [levelParams(level - 1, d), levelParams(level, d)];
      const where = `${d.id} level ${level}`;
      assert.ok(cur.pacmanSpeed > prev.pacmanSpeed, `${where}: Pac-Man`);
      assert.ok(cur.ghostSpeed > prev.ghostSpeed, `${where}: ghosts`);
      assert.ok(cur.frightenedDuration < prev.frightenedDuration, `${where}: power-up`);
      assert.ok(cur.waves[0][0] < prev.waves[0][0], `${where}: scatter`);
    }
  }
});

test('Endless on Easy catches up with the last stage of Normal, but presets never swap places', () => {
  const [easy, normal] = [levelParams(12, DIFFICULTIES.easy), levelParams(PHASE_COUNT, DIFFICULTIES.normal)];
  assert.ok(easy.ghostSpeed / easy.pacmanSpeed > normal.ghostSpeed / normal.pacmanSpeed);
  assert.ok(easy.frightenedDuration < normal.frightenedDuration);
  const order = ['easy', 'normal', 'hard', 'hardcore'];
  for (let level = 1; level <= 100; level++) {
    for (let i = 1; i < order.length; i++) {
      const [a, b] = [levelParams(level, DIFFICULTIES[order[i - 1]]), levelParams(level, DIFFICULTIES[order[i]])];
      const where = `level ${level}: ${order[i - 1]} vs ${order[i]}`;
      assert.ok(a.ghostSpeed <= b.ghostSpeed && a.frightenedDuration >= b.frightenedDuration && a.waves[0][0] >= b.waves[0][0], where);
    }
  }
});

test('Endless mazes: all five on every lap, an advanced one first, never the same twice in a row', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(stageIndexForLevel), [0, 1, 2, 3, 4], 'the campaign keeps its order');
  assert.ok(stageIndexForLevel(6) >= 2);
  for (let lap = 1; lap < 5; lap++) {
    const levels = [1, 2, 3, 4, 5].map((n) => lap * PHASE_COUNT + n);
    assert.equal(new Set(levels.map(stageIndexForLevel)).size, PHASE_COUNT);
    for (const n of levels) assert.notEqual(stageIndexForLevel(n), stageIndexForLevel(n - 1), `level ${n}`);
  }
});

test('Endless never gets easier than the last stage: ghost pressure stays at least at stage 5', () => {
  for (const d of Object.values(DIFFICULTIES)) {
    const ratio = (level) => {
      const p = levelParams(level, d);
      return p.ghostSpeed / p.pacmanSpeed;
    };
    const final = ratio(PHASE_COUNT);
    for (let level = PHASE_COUNT + 1; level <= 40; level++) {
      assert.ok(ratio(level) >= final - 0.02, `${d.id} level ${level}: ${ratio(level).toFixed(2)} vs stage 5 ${final.toFixed(2)}`);
    }
  }
});

test('Endless keeps getting harder: no level is kinder than the one before, no lap a copy of the last', () => {
  for (const d of Object.values(DIFFICULTIES)) {
    const at = (level) => {
      const p = levelParams(level, d);
      return { ratio: p.ghostSpeed / p.pacmanSpeed, fright: p.frightenedDuration, scatter: p.waves[0][0], release: p.ghostReleases[3] };
    };
    for (let level = PHASE_COUNT + 1; level <= 100; level++) {
      const [prev, cur] = [at(level - 1), at(level)];
      const where = `${d.id} level ${level}`;
      assert.ok(cur.fright <= prev.fright, `${where}: power-up ${prev.fright}s -> ${cur.fright}s`);
      assert.ok(cur.scatter <= prev.scatter, `${where}: scatter`);
      assert.ok(cur.release <= prev.release, `${where}: releases`);
      assert.ok(cur.ratio >= prev.ratio - 0.001, `${where}: ghost speed`);
    }
    for (let lap = 1; lap < 15; lap++) {
      const [a, b] = [at(lap * PHASE_COUNT + 1), at((lap + 1) * PHASE_COUNT + 1)];
      assert.ok(b.fright < a.fright && b.scatter < a.scatter, `${d.id}: lap ${lap + 1} is harder than lap ${lap}`);
    }
  }
});

const isWall = (t) => t === TILE.WALL || t === TILE.VOID;

test('every maze is really a different maze', () => {
  for (let a = 0; a < PHASES.length; a++) {
    for (let b = a + 1; b < PHASES.length; b++) {
      let same = 0;
      PHASES[a].map.forEach((row, r) => row.forEach((t, c) => { if (isWall(t) === isWall(PHASES[b].map[r][c])) same++; }));
      const share = same / (ROWS * COLS);
      assert.ok(share < 0.8, `${PHASES[a].id} and ${PHASES[b].id} are ${Math.round(share * 100)}% the same`);
    }
  }
});

for (const [i, phase] of PHASES.entries()) {
  test(`stage ${i + 1} (${phase.id}): symmetric${i ? ', no dead ends, no open squares' : ''}`, () => {
    const open = (c, r) => r >= 0 && r < ROWS && !isWall(phase.map[r][(c + COLS) % COLS]);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        assert.equal(open(c, r), open(COLS - 1 - c, r), `(${c},${r}) is mirrored`);
        const tile = phase.map[r][c];
        if (i === 0) continue; // the classic maze keeps its corner pockets and the alcove above the ghost house
        if (!open(c, r) || tile === TILE.HOUSE || tile === TILE.DOOR || tile === TILE.PORTAL) continue;
        const exits = [open(c - 1, r), open(c + 1, r), open(c, r - 1), open(c, r + 1)].filter(Boolean).length;
        assert.ok(exits >= 2, `dead end at (${c},${r})`);
        assert.ok(!(c < COLS - 1 && open(c + 1, r) && open(c, r + 1) && open(c + 1, r + 1)), `open square at (${c},${r})`);
      }
    }
  });
}

test('fruit powers: none on the first stage, only known ones after it', () => {
  assert.deepEqual(PHASES[0].fruit.effects, []);
  for (const phase of PHASES.slice(1)) {
    assert.ok(phase.fruit.effects.length > 0, phase.id);
    for (const id of phase.fruit.effects) assert.ok(FRUIT_EFFECTS[id]?.duration > 0, id);
  }
});
