import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actualStats, damageRolls, defaultConditions, newBuild, reverseDamage, summarizeItems, validateBuild, type Match } from '../src/battle.ts';

const scizor = { ...newBuild('Scizor'), ability: 'Technician' };
const dragonite = { ...newBuild('Dragonite'), ability: 'Multiscale' };

test('both abilities contribute to the Champions physical damage rolls', () => {
  const c = defaultConditions();
  const boosted = damageRolls(scizor, dragonite, 'Bullet Punch', c);
  assert.deepEqual(boosted.rolls, [22,22,23,23,24,24,24,24,24,24,25,25,25,26,26,27]);
  assert.equal(damageRolls({ ...scizor, ability: 'Swarm' }, dragonite, 'Bullet Punch', c).rolls[0], 15);
  assert.equal(damageRolls(scizor, { ...dragonite, ability: 'Inner Focus' }, 'Bullet Punch', c).rolls[0], 45);
  c.defender.hp = 165;
  assert.equal(damageRolls(scizor, dragonite, 'Bullet Punch', c).rolls[0], 45);
});

test('Levitate grants immunity until bypassed by Mold Breaker', () => {
  const c = defaultConditions();
  const defender = newBuild('Rotom-Wash');
  const attacker = { ...newBuild('Excadrill'), ability: 'Sand Rush' };
  assert.deepEqual(damageRolls(attacker, defender, 'Earthquake', c).rolls, [0]);
  assert.ok(damageRolls({ ...attacker, ability: 'Mold Breaker' }, defender, 'Earthquake', c).rolls[0] > 0);
});

test('selecting a triggered ability changes special damage', () => {
  const attacker = { ...newBuild('Chandelure'), ability: 'Flash Fire' };
  const defender = newBuild('Garchomp');
  const c = defaultConditions();
  const inactive = damageRolls(attacker, defender, 'Flamethrower', c).rolls;
  c.attacker.abilityOn = true;
  const active = damageRolls(attacker, defender, 'Flamethrower', c).rolls;
  assert.deepEqual([inactive[0], inactive.at(-1), active[0], active.at(-1)], [40,48,60,71]);
});

test('reverse calculation includes the true build and only exact rolls', () => {
  const c = defaultConditions();
  const attacker = { ...scizor, nature: 'Adamant', item: 'Life Orb', points: { ...scizor.points, atk: 32 } };
  const before = actualStats(dragonite).hp;
  const loss = damageRolls(attacker, dragonite, 'Bullet Punch', c).rolls[7];
  const { stat, matches } = reverseDamage(attacker.species, '', '?', dragonite, 'Bullet Punch', c, { before, loss, fainted: false });
  assert.equal(stat, 'atk');
  assert.ok(matches.some(m => m.ability === 'Technician' && m.items.includes('Life Orb') &&
    m.natureNames.includes('Adamant') && m.points.includes(32)));
  assert.ok(matches.every(m => m.rolls.includes(loss)));
});

test('rolls inside a raw range can be impossible and KO rolls are capped by remaining HP', () => {
  const c = defaultConditions();
  const target = { ...dragonite, ability: 'Inner Focus' };
  assert.ok(!reverseDamage('Scizor', 'Technician', '', target, 'Bullet Punch', c,
    { before: 166, loss: 47, fainted: false }).matches.some(m => m.nature === '無補正' && m.points.includes(0)));
  const { matches } = reverseDamage('Scizor', 'Technician', '', target, 'Bullet Punch', c, { before: 30, loss: 30, fainted: true });
  assert.ok(matches.some(m => m.rolls.every(roll => roll > 30) && m.matching === 16));
});

test('damage-neutral items are grouped and unrelated stat allocations are omitted', () => {
  const { matches } = reverseDamage('Scizor', 'Technician', '?', dragonite, 'Bullet Punch', defaultConditions(),
    { before: 166, loss: 22, fainted: false });
  assert.ok(matches.some(m => m.items.includes('') && m.items.includes('Leftovers')));
  assert.ok(matches.every(m => m.points.every(point => point >= 0 && point <= 32)));
});

test('item summaries have one row per item, preserve gaps, and retain the matching variants', () => {
  const match: Match = {
    ability: 'Technician', items: ['', 'Leftovers'], nature: '上昇', natureNames: ['Adamant'],
    points: [0, 1], rolls: [22], matching: 1,
  };
  const grouped = summarizeItems([
    match,
    { ...match, items: ['Leftovers'], points: [1, 4] },
    { ...match, items: ['Leftovers'], ability: 'Swarm', points: [7] },
  ]);
  assert.deepEqual(grouped.map(({ name, points }) => [name, points]), [['', [0, 1]], ['Leftovers', [0, 1, 4, 7]]]);
  assert.deepEqual(grouped[1].variants.map(({ ability, points }) => [ability, points]), [
    ['Technician', [0, 1, 4]], ['Swarm', [7]],
  ]);
});

test('invalid allocations and unsupported mechanics have a specific error', () => {
  assert.match(validateBuild({ ...scizor, points: { hp: 3, atk: 32, def: 0, spa: 0, spd: 0, spe: 32 } }), /66/);
  assert.throws(() => damageRolls(scizor, dragonite, 'Dual Wingbeat', defaultConditions()), /対応範囲外/);
});
