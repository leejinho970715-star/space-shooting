import assert from 'node:assert/strict';
import test from 'node:test';
import { advance, difficulty, newFlight } from '../dist/rules.mjs';

test('30-second boundaries add enemies and speed and shorten attack intervals', () => {
  const first = difficulty(0);
  assert.deepEqual(difficulty(29.999), first);
  for (const [n, seconds] of [30, 60, 90, 120].entries()) {
    const previous = difficulty(seconds - .01);
    const next = difficulty(seconds);
    assert.equal(next.wave, n + 2);
    assert.ok(next.population > previous.population && next.speed > previous.speed);
    assert.ok(next.fireDelay < previous.fireDelay && next.diveDelay < previous.diveDelay);
  }
  const flight = newFlight();
  flight.time = 29.995;
  advance(flight, .01, {});
  assert.equal(flight.wave, 2);
  assert.deepEqual(flight.events, [{ type: 'wave' }]);
});

test('laser scores for a hit enemy, and three separate hits end the game', () => {
  const flight = newFlight();
  flight.lasers = [{ x: 294, y: 113 }];
  flight.enemies = [{ slot: 1, side: 1, kind: 1, age: 2, hp: 1, hit: 0 }];
  advance(flight, .01, {});
  assert.equal(flight.score, 120);
  assert.equal(flight.kills, 1);
  const hit = () => {
    flight.threats.push({ x: flight.player.x, y: flight.player.y, vx: 0, vy: 0 });
    advance(flight, .01, {});
  };
  hit();
  hit();
  assert.equal(flight.life, 2);
  for (let i = 0; i < 2; i += 1) {
    flight.player.guard = 0;
    hit();
  }
  assert.equal(flight.life, 0);
  assert.equal(flight.over, true);
});
