export const width = 520;
export const height = 640;
export const interval = 30;
export const ships = [
  { name: 'fighter', size: 68, color: '#80fff3' },
  { name: 'scout', size: 47, color: '#c685ff', hp: 1, points: 120 },
  { name: 'armored', size: 53, color: '#ff9950', hp: 3, points: 300 },
  { name: 'diver', size: 49, color: '#7affc8', hp: 2, points: 240 },
];

const clamp = (number, min, max) => Math.min(max, Math.max(min, number));
export function difficulty(time) {
  const level = Math.floor(time / interval);
  return {
    wave: level + 1,
    population: Math.min(36, 8 + 4 * level),
    speed: Math.min(3.2, 1 + .19 * level),
    fireDelay: Math.max(.29, 2.15 * .79 ** level),
    diveDelay: Math.max(.65, 5 * .81 ** level),
  };
}

export function newFlight() {
  return {
    time: 0, drift: 0, wave: 1, score: 0, kills: 0, life: 3, over: false,
    player: { x: width / 2, y: 583, bank: 0, guard: 0 },
    enemies: [], lasers: [], threats: [], events: [], spawn: 0, fire: 6, dive: 7, cooldown: 0,
  };
}

function formation(slot, drift) {
  return {
    x: width / 2 + (Math.floor(slot / 2) % 4 - 1.5) * Math.sign(slot % 2 - .5) * 49
      + Math.sign(slot % 2 - .5) * 106 + Math.sin(drift) * 34,
    y: 105 + Math.floor(slot / 8) * 52 + Math.sin(drift * .92 + slot * .34) * 9,
  };
}

function equipEnemy(state, slot, random) {
  const pick = random();
  const kind = state.wave >= 2 && pick < .23 ? 2 : state.wave >= 3 && pick < .46 ? 3 : 1;
  const side = slot % 2 ? 1 : -1;
  state.enemies.push({
    slot, kind, hp: ships[kind].hp, age: 0, dive: null, x: width / 2 + side * 310,
    y: 55, z: -250, bank: 0, side, hit: 0,
  });
}

function setEnemyPosition(enemy, time, drift, speed) {
  const slot = formation(enemy.slot, drift);
  if (enemy.age < 1.15) {
    const progress = enemy.age / 1.15;
    const ease = 1 - (1 - progress) ** 3;
    enemy.x = slot.x + (width / 2 + enemy.side * 310 - slot.x) * (1 - ease);
    enemy.y = 47 + (slot.y - 47) * ease - Math.sin(progress * Math.PI) * 33;
    enemy.z = -250 * (1 - ease);
    enemy.bank = enemy.side * (1 - progress) * .7;
    return;
  }
  const attack = enemy.dive;
  if (attack) {
    const phase = (time - attack.time) * (.51 + .22 * speed + (enemy.kind === 3 ? .15 : 0));
    if (phase < 1) {
      const steering = (attack.x - slot.x) * Math.sin(phase * Math.PI) * .8;
      enemy.x = clamp(slot.x + steering + enemy.side * Math.sin(phase * 2 * Math.PI) * 84, 26, width - 26);
      enemy.y = slot.y + Math.sin(phase * Math.PI) ** 1.55 * (631 - slot.y);
      enemy.z = 65 * Math.sin(phase * Math.PI);
      enemy.bank = enemy.side * Math.cos(phase * 2 * Math.PI) * .7 * Math.sin(phase * Math.PI);
      return;
    }
    enemy.dive = null;
  }
  enemy.x = slot.x;
  enemy.y = slot.y;
  enemy.z = 0;
  enemy.bank = Math.cos(drift + enemy.slot * .22) * .18;
}

function hitPlayer(state) {
  if (state.player.guard > 0 || state.over) return;
  state.life -= 1;
  state.player.guard = 1.55;
  state.events.push({ type: 'hurt', x: state.player.x, y: state.player.y });
  state.over = state.life === 0;
}

export function advance(state, dt, controls, random = Math.random) {
  state.events.length = 0;
  if (state.over) return;
  state.time += dt;
  const tune = difficulty(state.time);
  state.drift += dt * tune.speed * 1.35;
  if (tune.wave !== state.wave) {
    state.wave = tune.wave;
    state.spawn = Math.min(state.spawn, .12);
    state.events.push({ type: 'wave' });
  }
  const player = state.player;
  const oldX = player.x;
  const movement = controls.target == null
    ? (controls.direction ?? 0) * 415 * dt
    : clamp(controls.target - player.x, -690 * dt, 690 * dt);
  player.x = clamp(player.x + movement, 24, width - 24);
  player.bank += (clamp((player.x - oldX) / (dt * 610), -.68, .68) - player.bank) * Math.min(1, dt * 13);
  player.guard = Math.max(0, player.guard - dt);
  state.cooldown -= dt;
  if (controls.fire && state.cooldown <= 0) {
    state.cooldown = .15;
    state.lasers.push({ x: player.x, y: player.y - 26 });
    state.events.push({ type: 'shot' });
  }

  state.spawn -= dt;
  if (state.enemies.length < tune.population && state.spawn <= 0) {
    const occupied = new Set(state.enemies.map(enemy => enemy.slot));
    let slot = 0;
    while (occupied.has(slot)) slot += 1;
    equipEnemy(state, slot, random);
    state.spawn = state.time < 3 ? .18 : Math.max(.13, 1.25 / tune.speed);
  }
  for (const enemy of state.enemies) {
    enemy.age += dt;
    enemy.hit = Math.max(0, enemy.hit - dt);
    setEnemyPosition(enemy, state.time, state.drift, tune.speed);
    if (enemy.dive && Math.abs(enemy.x - player.x) < 27 && Math.abs(enemy.y - player.y) < 27) {
      hitPlayer(state);
    }
  }

  const settled = state.enemies.filter(enemy => enemy.age >= 1.15 && enemy.hp > 0);
  state.dive -= dt;
  if (state.dive <= 0 && settled.length) {
    const choices = settled.filter(enemy => !enemy.dive && enemy.kind !== 2);
    if (choices.length) {
      const enemy = choices[Math.floor(random() * choices.length)];
      enemy.dive = { time: state.time, x: player.x };
    }
    state.dive = tune.diveDelay;
  }
  state.fire -= dt;
  if (state.fire <= 0 && settled.length) {
    const enemy = settled[Math.floor(random() * settled.length)];
    const volley = enemy.kind === 2 ? [-72, 0, 72] : [0];
    for (const spread of volley) {
      state.threats.push({
        x: enemy.x, y: enemy.y + 20, vx: clamp((player.x - enemy.x) * .46, -100, 100) * tune.speed + spread,
        vy: 120 + 48 * tune.speed, color: ships[enemy.kind].color,
      });
    }
    state.fire = tune.fireDelay;
  }
  for (const shot of state.lasers) {
    const oldY = shot.y;
    shot.y -= dt * 740;
    const target = state.enemies.filter(enemy => enemy.hp > 0 && enemy.z > -95
      && Math.abs(shot.x - enemy.x) < ships[enemy.kind].size * .35
      && enemy.y >= shot.y - 18 && enemy.y <= oldY + 18)
      .sort((a, b) => b.y - a.y)[0];
    if (!target) continue;
    shot.y = -99;
    target.hp -= 1;
    target.hit = .12;
    if (target.hp === 0) {
      state.score += ships[target.kind].points + (target.dive ? 70 : 0);
      state.kills += 1;
      state.events.push({ type: 'burst', x: target.x, y: target.y, color: ships[target.kind].color });
    } else {
      state.events.push({ type: 'hit', x: target.x, y: target.y, color: ships[target.kind].color });
    }
  }
  for (const shot of state.threats) {
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
    if (Math.abs(shot.x - player.x) < 19 && Math.abs(shot.y - player.y) < 21) {
      shot.y = height + 30;
      hitPlayer(state);
    }
  }
  if (state.enemies.some(enemy => enemy.hp === 0)) state.spawn = Math.max(state.spawn, .52);
  state.enemies = state.enemies.filter(enemy => enemy.hp > 0);
  state.lasers = state.lasers.filter(shot => shot.y > -20);
  state.threats = state.threats.filter(shot => shot.y < height + 10 && shot.x > -20 && shot.x < width + 20);
}
