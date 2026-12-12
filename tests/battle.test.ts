import assert from 'node:assert/strict';
import { test } from 'node:test';
import { abilityWeather, actualStats, baseForm, battleForm, candidateItemLabel, damageRolls, damageStatsFor, defaultConditions, items, jp, megaFormsFor, megaStoneFor, natureSign, newBuild, reverseDamage, reverseItemChoices, rosterItemChoices, species, summarizeItems, validateBuild, type Match } from '../src/battle.ts';
import { learnedAttacks } from '../src/learnsets.ts';

const scizor = { ...newBuild('Scizor'), ability: 'Technician' };
const dragonite = { ...newBuild('Dragonite'), ability: 'Multiscale' };

test('calculator nature signs apply to the move’s damage stats without changing other stats', () => {
  assert.deepEqual(damageStatsFor('Earthquake'), { attacker: 'atk', defender: 'def' });
  assert.deepEqual(damageStatsFor('Flamethrower'), { attacker: 'spa', defender: 'spd' });
  assert.deepEqual(damageStatsFor('Psyshock'), { attacker: 'spa', defender: 'def' });
  assert.equal(natureSign('Bold', 'def'), '+');
  assert.equal(natureSign('Bold', 'atk'), '-');
  assert.equal(natureSign('Bold', 'spd'), '0');

  const attacker = newBuild('Alakazam');
  const defender = newBuild('Blastoise');
  const boosted = { stat: 'spa', sign: '+' } as const;
  const baseStats = actualStats(attacker);
  assert.deepEqual(actualStats(attacker, boosted), { ...baseStats, spa: Math.floor(baseStats.spa * 1.1) });

  const c = defaultConditions();
  const base = damageRolls(attacker, defender, 'Psyshock', c);
  const stronger = damageRolls(attacker, defender, 'Psyshock', c, { attacker: boosted });
  const weaker = damageRolls(attacker, defender, 'Psyshock', c, { attacker: { stat: 'spa', sign: '-' } });
  const guarded = damageRolls(attacker, defender, 'Psyshock', c, { defender: { stat: 'def', sign: '+' } });
  assert.ok(stronger.rolls[0] > base.rolls[0] && weaker.rolls[0] < base.rolls[0]);
  assert.ok(guarded.rolls[0] < base.rolls[0]);
  assert.deepEqual(damageRolls({ ...attacker, nature: 'Modest' }, defender, 'Psyshock', c).rolls, stronger.rolls);
});

test('weather, ranks, and screens affect forward damage with a nature sign', () => {
  const attacker = newBuild('Charizard');
  const defender = newBuild('Venusaur');
  const c = defaultConditions();
  const firstRoll = (conditions: typeof c) => damageRolls(attacker, defender, 'Flamethrower', conditions,
    { attacker: { stat: 'spa', sign: '+' } }).rolls[0];
  const base = firstRoll(c);
  assert.ok(firstRoll({ ...c, weather: 'Sun' }) > base);
  assert.ok(firstRoll({ ...c, weather: 'Rain' }) < base);
  assert.ok(firstRoll({ ...c, attacker: { ...c.attacker, boosts: { spa: 2 } } }) > base);
  assert.ok(firstRoll({ ...c, defender: { ...c.defender, boosts: { spd: 2 } } }) < base);
  assert.ok(firstRoll({ ...c, wall: true }) < base);
});

test('a single wall follows the move category and burn affects physical damage', () => {
  const attacker = newBuild('Garchomp');
  const defender = newBuild('Registeel');
  const c = defaultConditions();
  const burned = { ...c, attacker: { ...c.attacker, status: 'brn' as const } };
  const physical = damageRolls(attacker, defender, 'Earthquake', c).rolls;
  assert.ok(damageRolls(attacker, defender, 'Earthquake', { ...c, wall: true }).rolls[0] < physical[0]);
  assert.ok(damageRolls(attacker, defender, 'Earthquake', burned).rolls[0] < physical[0]);
  const special = newBuild('Alakazam');
  const psyshock = damageRolls(special, defender, 'Psyshock', c).rolls;
  assert.ok(damageRolls(special, defender, 'Psyshock', { ...c, wall: true }).rolls[0] < psyshock[0]);
  assert.deepEqual(damageRolls(special, defender, 'Psyshock', burned).rolls, psyshock);
});

test('automatic weather prioritizes the attacker’s ability and supports a manual override', () => {
  const attacker = { ...newBuild('Ninetales'), ability: 'Drought' };
  const defender = { ...newBuild('Pelipper'), ability: 'Drizzle' };
  const c = defaultConditions();
  const rolls = (weather: typeof c.weather, source = attacker) => damageRolls(source, defender, 'Flamethrower', { ...c, weather }).rolls;
  assert.deepEqual(rolls(undefined), rolls('Sun'));
  assert.ok(rolls('Sun')[0] > rolls(null)[0] && rolls(null)[0] > rolls('Rain')[0]);
  const flashFire = { ...attacker, ability: 'Flash Fire' };
  assert.deepEqual(rolls(undefined, flashFire), rolls('Rain', flashFire));
  assert.equal(abilityWeather('Sand Stream', 'Snow Warning'), 'Sand');
  assert.equal(abilityWeather('Mega Sol', 'Snow Warning'), 'Snow');
  const target = newBuild('Blastoise');
  const loss = damageRolls(attacker, target, 'Flamethrower', c).losses[0];
  const matches = reverseDamage('Ninetales', '', '', target, 'Flamethrower', c,
    { before: actualStats(target).hp, loss, fainted: false }).matches;
  assert.ok(matches.some(match => match.ability === 'Drought' && match.points.includes(0)));
});

test('remaining HP starts at the current value and includes Focus Sash survival', () => {
  const attacker = newBuild('Garchomp');
  const defender = { ...newBuild('Salazzle'), item: 'Focus Sash' };
  const c = defaultConditions();
  const full = damageRolls(attacker, defender, 'Earthquake', c);
  assert.equal(full.currentHP, full.maxHP);
  assert.ok(full.rolls.every(roll => roll >= full.maxHP));
  assert.ok(full.losses.every(loss => full.currentHP - loss === 1));

  const chipped = damageRolls(attacker, defender, 'Earthquake', { ...c, defender: { ...c.defender, hp: 20 } });
  assert.equal(chipped.currentHP, 20);
  assert.equal(chipped.maxHP, full.maxHP);
  assert.deepEqual(chipped.rolls, full.rolls);
  assert.ok(chipped.losses.every(loss => chipped.currentHP - loss === 0));
});

test('Mega forms share their base selection and apply the matching stats, ability, and stone', () => {
  const charizard = { ...newBuild('Charizard'), ability: 'Solar Power', item: 'Life Orb', nature: 'Adamant' };
  charizard.points.atk = 32;
  assert.deepEqual(megaFormsFor('Charizard'), ['Charizard-Mega-X', 'Charizard-Mega-Y']);
  assert.deepEqual(megaFormsFor('Garchomp'), ['Garchomp-Mega', 'Garchomp-Mega-Z']);
  assert.deepEqual(megaFormsFor('Rotom-Wash'), []);
  assert.equal(baseForm('Tatsugiri-Droopy-Mega'), 'Tatsugiri-Droopy');
  assert.equal(megaStoneFor('Meowstic-F-Mega'), 'Meowsticite');

  const mega = battleForm(charizard, 'Charizard-Mega-X');
  assert.equal(mega.item, 'Charizardite X');
  assert.equal(mega.ability, 'Tough Claws');
  assert.equal(mega.nature, charizard.nature);
  assert.deepEqual(mega.points, charizard.points);
  assert.ok(actualStats(mega).atk > actualStats(charizard).atk);
  assert.equal(battleForm(charizard, baseForm(mega.species)), charizard);
  assert.equal(battleForm(mega, 'Charizard').item, 'Charizardite X');
  assert.equal(battleForm(charizard, 'Garchomp-Mega'), charizard);

  const c = defaultConditions();
  const pikachu = newBuild('Pikachu');
  assert.ok(damageRolls(pikachu, mega, 'Thunderbolt', c).rolls[0] < damageRolls(pikachu, charizard, 'Thunderbolt', c).rolls[0]);
});

test('reverse damage for a Mega Pokémon only considers its required stone', () => {
  const attacker = battleForm(newBuild('Garchomp'), 'Garchomp-Mega-Z');
  const defender = newBuild('Registeel');
  const c = defaultConditions();
  const { maxHP, losses } = damageRolls(attacker, defender, 'Earthquake', c);
  assert.ok(losses[0] < maxHP);
  assert.deepEqual(reverseItemChoices(attacker.species, '', defender, 'Earthquake', c), []);
  const result = reverseDamage(attacker.species, '', '?', defender, 'Earthquake', c,
    { before: maxHP, loss: losses[0], fainted: false });
  assert.deepEqual(summarizeItems(result.matches).map(row => row.name), ['Garchompite Z']);
  assert.ok(result.matches.every(match => match.ability === 'Levitate'));
});

test('roster item choices keep only the species-compatible Mega Stones and prioritize practical defaults', () => {
  const charizard = rosterItemChoices('Charizard');
  assert.ok(charizard.featured.includes('Focus Sash') && charizard.featured.includes('Rocky Helmet'));
  assert.ok(charizard.featured.includes('Charizardite X') && charizard.featured.includes('Charizardite Y'));
  assert.ok(charizard.available.includes('Shell Bell') && !charizard.featured.includes('Shell Bell'));
  assert.ok(!charizard.available.includes('Garchompite'));
  assert.ok(!rosterItemChoices('Charizard-Mega-X').available.includes('Charizardite Y'));
  assert.ok(rosterItemChoices('Tatsugiri-Droopy-Mega').featured.includes('Tatsugirinite'));
});

test('reverse item menu follows move category, effective type, and type effectiveness', () => {
  const c = defaultConditions();
  const ground = reverseItemChoices('Flygon', 'Levitate', newBuild(), 'Earthquake', c);
  assert.ok(ground.includes('Soft Sand') && ground.includes('Choice Band'));
  assert.ok(!ground.some(item => ['Expert Belt', 'Choice Specs', 'Charcoal', 'Leftovers', 'Garchompite'].includes(item)));
  assert.ok(reverseItemChoices('Flygon', 'Levitate', newBuild('Registeel'), 'Earthquake', c).includes('Expert Belt'));

  const fairy = reverseItemChoices('Sylveon', 'Pixilate', newBuild(), 'Hyper Voice', c);
  assert.ok(fairy.includes('Fairy Feather') && fairy.includes('Choice Specs'));
  assert.ok(!fairy.includes('Silk Scarf') && !fairy.includes('Choice Band'));
});

test('Champions move lists contain learned attacks and respect battle and appliance forms', () => {
  const garchomp = learnedAttacks('Garchomp');
  assert.ok(garchomp.includes('Earthquake'));
  assert.ok(!garchomp.includes('Hydro Pump') && !garchomp.includes('Protect'));
  assert.ok(learnedAttacks('Rotom-Wash').includes('Hydro Pump'));
  assert.ok(!learnedAttacks('Rotom-Wash').includes('Overheat'));
  assert.ok(learnedAttacks('Rotom-Heat').includes('Overheat'));
  assert.deepEqual(learnedAttacks('Charizard-Mega-X'), learnedAttacks('Charizard'));
  assert.ok(learnedAttacks('Floette-Mega').includes('Light of Ruin'));
  assert.deepEqual(learnedAttacks('Ditto'), []);
});

test('new Champions species can be saved and used in both calculations', () => {
  const attacker = newBuild('Flygon');
  const defender = newBuild('Registeel');
  assert.ok(species.includes(attacker.species));
  assert.equal(jp(attacker.species), 'フライゴン');
  assert.equal(validateBuild(attacker), '');
  assert.deepEqual(actualStats(attacker), { hp: 155, atk: 120, def: 100, spa: 100, spd: 100, spe: 120 });
  assert.ok(learnedAttacks('Latias-Mega').includes('Mist Ball'));
  assert.ok(learnedAttacks('Tatsugiri-Droopy-Mega').includes('Hydro Pump'));
  assert.ok(items.includes('Heatranite') && items.includes('Tatsugirinite'));
  const c = defaultConditions();
  const before = actualStats(defender).hp;
  const loss = damageRolls(attacker, defender, 'Earthquake', c).rolls[0];
  const { matches } = reverseDamage(attacker.species, attacker.ability, '', defender, 'Earthquake', c,
    { before, loss, fainted: false });
  assert.ok(matches.some(match => match.nature === '無補正' && match.points.includes(0)));
});

test('new Champions ability modifiers and HP-dependent move powers apply to damage', () => {
  const grumpig = newBuild('Grumpig');
  const c = defaultConditions();
  assert.equal(damageRolls(newBuild('Regieleki'), grumpig, 'Thunder Cage', c).rolls.at(-1), 66);
  assert.equal(damageRolls(newBuild('Regidrago'), grumpig, 'Dragon Energy', c).rolls.at(-1), 139);
  assert.equal(damageRolls(newBuild('Tatsugiri-Curly-Mega'), grumpig, 'Hydro Pump', c).rolls.at(-1), 132);
  assert.equal(damageRolls({ ...newBuild('Porygon-Z'), ability: 'Download' }, newBuild(), 'Tri Attack', c).rolls.at(-1), 118);

  const regigigas = newBuild('Regigigas');
  assert.equal(damageRolls(regigigas, grumpig, 'Crush Grip', c).rolls.at(-1), 169);
  c.attacker.abilityOn = true;
  assert.equal(damageRolls(regigigas, grumpig, 'Crush Grip', c).rolls.at(-1), 85);
  c.defender.hp = 78;
  assert.equal(damageRolls(regigigas, grumpig, 'Crush Grip', c).movePower, 60);

  const zangoose = { ...newBuild('Zangoose'), ability: 'Toxic Boost' };
  c.attacker.status = 'psn';
  assert.equal(damageRolls(zangoose, grumpig, 'Quick Attack', c).rolls.at(-1), 85);
});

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
    m.nature === '上昇' && m.points.includes(32)));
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

test('damage-neutral held items are represented by the unboosted hypothesis', () => {
  const { matches } = reverseDamage('Scizor', 'Technician', '?', dragonite, 'Bullet Punch', defaultConditions(),
    { before: 166, loss: 22, fainted: false });
  assert.ok(matches.some(m => m.items.includes('')));
  assert.ok(matches.every(m => !m.items.some(item => ['Leftovers', 'Rocky Helmet', 'Choice Scarf'].includes(item))));
  assert.ok(matches.every(m => m.points.every(point => point >= 0 && point <= 32)));
});

test('Choice Band and Choice Specs change only damage using their respective offensive stat', () => {
  const attacker = { ...newBuild(), nature: 'Jolly', points: { ...newBuild().points, atk: 32 } };
  const defender = newBuild();
  const c = defaultConditions();
  const band = damageRolls({ ...attacker, item: 'Choice Band' }, defender, 'Earthquake', c);
  assert.deepEqual([band.rolls[0], band.rolls.at(-1)], [135, 159]);
  assert.equal(band.appliedItem, 'Choice Band');
  assert.equal(damageRolls({ ...attacker, item: 'Choice Specs' }, defender, 'Earthquake', c).appliedItem, undefined);
  const specs = damageRolls({ ...attacker, item: 'Choice Specs' }, defender, 'Flamethrower', c);
  assert.equal(specs.appliedItem, 'Choice Specs');
  assert.ok(specs.rolls[0] > damageRolls(attacker, defender, 'Flamethrower', c).rolls[0]);
  assert.equal(damageRolls({ ...attacker, item: 'Choice Band' }, defender, 'Flamethrower', c).appliedItem, undefined);
});

test('ground item and Choice Band are compared on Earthquake; Expert Belt requires net weakness', () => {
  const c = defaultConditions();
  const defender = { ...newBuild(), points: { ...newBuild().points, hp: 32 } };
  const before = actualStats(defender).hp;
  const rows = summarizeItems(reverseDamage('Garchomp', 'Sand Veil', '?', defender, 'Earthquake', c,
    { before, loss: 106, fainted: false }).matches);
  const labels = rows.map(row => candidateItemLabel(row.name, 'Earthquake'));
  assert.ok(labels.includes('持ち物なし（×1）'));
  assert.ok(labels.includes('こだわりハチマキ（×1.5）'));
  assert.ok(labels.includes('やわらかいすな（×1.2）'));
  assert.ok(!rows.some(row => ['Expert Belt', 'Charcoal', 'Choice Specs', 'Muscle Band'].includes(row.name)));
  const knownItem = reverseDamage('Garchomp', 'Sand Veil', 'Muscle Band', defender, 'Earthquake', c,
    { before, loss: 106, fainted: false });
  assert.deepEqual(summarizeItems(knownItem.matches).map(row => row.name), ['Muscle Band']);

  const weak = newBuild('Excadrill');
  const weakHP = actualStats(weak).hp;
  const loss = damageRolls({ ...newBuild(), item: 'Expert Belt' }, weak, 'Earthquake', c).losses[0];
  const weakRows = summarizeItems(reverseDamage('Garchomp', 'Sand Veil', '?', weak, 'Earthquake', c,
    { before: weakHP, loss, fainted: loss === weakHP }).matches);
  assert.ok(weakRows.some(row => candidateItemLabel(row.name, 'Earthquake') === 'たつじんのおび（×1.2）'));
});

test('type-specific items follow the actual move type after an ability changes it', () => {
  const c = defaultConditions();
  const attacker = { ...newBuild('Sylveon'), ability: 'Pixilate', item: 'Fairy Feather' };
  const defender = { ...newBuild(), points: { ...newBuild().points, hp: 32 } };
  const before = actualStats(defender).hp;
  const loss = damageRolls(attacker, defender, 'Hyper Voice', c).losses[0];
  const rows = summarizeItems(reverseDamage(attacker.species, attacker.ability, '?', defender, 'Hyper Voice', c,
    { before, loss, fainted: loss === before }).matches);
  assert.ok(rows.some(row => row.name === 'Fairy Feather'));
  assert.ok(!rows.some(row => row.name === 'Silk Scarf' || row.name === 'Normal Gem'));
});

test('item summaries group only spreads with the same ability, nature modifier, and odds', () => {
  const match: Match = {
    ability: 'Technician', items: ['', 'Life Orb'], nature: '上昇',
    points: [0, 1], rolls: Array(16).fill(22), matching: 1,
  };
  const grouped = summarizeItems([
    match,
    { ...match, items: ['Life Orb'], points: [1, 4] },
    { ...match, items: ['Life Orb'], points: [5], matching: 2 },
    { ...match, items: ['Life Orb'], points: [6], nature: '下降' },
    { ...match, items: ['Life Orb'], points: [7], ability: 'Swarm' },
  ]);
  assert.deepEqual(grouped.map(({ name, points }) => [name, points]), [['', [0, 1]], ['Life Orb', [0, 1, 4, 5, 6, 7]]]);
  assert.deepEqual(grouped[1].variants.map(({ ability, nature, points, matching, total }) => [ability, nature, points, matching, total]), [
    ['Technician', '上昇', [0, 1, 4], 1, 16],
    ['Technician', '上昇', [5], 2, 16],
    ['Technician', '下降', [6], 1, 16],
    ['Swarm', '上昇', [7], 1, 16],
  ]);
});

test('invalid allocations and unsupported mechanics have a specific error', () => {
  assert.match(validateBuild({ ...scizor, points: { hp: 3, atk: 32, def: 0, spa: 0, spd: 0, spe: 32 } }), /66/);
  assert.throws(() => damageRolls(scizor, dragonite, 'Dual Wingbeat', defaultConditions()), /対応範囲外/);
});
