import { readFileSync, writeFileSync } from 'node:fs';

const implementation = new URL(import.meta.resolve('@smogon/calc/dist/mechanics/champions.js'));
const source = readFileSync(implementation, 'utf8');
let patched = source;

function replace(anchor, replacement) {
  if (patched.includes(replacement)) return;
  if (patched.split(anchor).length !== 2) throw new Error('Champions damage engine changed. Review the local mechanics updates.');
  patched = patched.replace(anchor, replacement);
}

const choiceModifiers = `    if ((attacker.hasItem('Choice Band') && move.category === 'Physical') ||
        (attacker.hasItem('Choice Specs') && move.category === 'Special')) {
        atMods.push(6144);
        desc.attackerItem = attacker.item;
    }
`;

// @smogon/calc 0.12.0 lists these items in Champions but omits their Attack/Sp. Atk modifiers.
// Apply them in the engine's stat multiplier chain so it handles rounding with abilities and ranks.
const attackEnd = '    return atMods;\n}\nexports.calculateAtModsChampions = calculateAtModsChampions;';
replace(attackEnd, choiceModifiers + attackEnd);

const intimidate = '    (0, util_2.checkIntimidate)(gen, defender, attacker);';
replace(intimidate, `${intimidate}
    (0, util_2.checkDownload)(attacker, defender, field.isWonderRoom);
    (0, util_2.checkDownload)(defender, attacker, field.isWonderRoom);
    if (attacker.hasAbility('Special Order')) attacker.boosts.spa = Math.min(6, attacker.boosts.spa + 1);
    if (defender.hasAbility('Special Order')) defender.boosts.spa = Math.min(6, defender.boosts.spa + 1);`);

replace(choiceModifiers, `    if (attacker.hasAbility('Slow Start') && attacker.abilityOn && move.category === 'Physical') {
        atMods.push(2048);
        desc.attackerAbility = attacker.ability;
    }
    else if (attacker.hasAbility('Transistor') && move.hasType('Electric')) {
        atMods.push(5325);
        desc.attackerAbility = attacker.ability;
    }
    else if (attacker.hasAbility("Dragon's Maw") && move.hasType('Dragon')) {
        atMods.push(6144);
        desc.attackerAbility = attacker.ability;
    }
${choiceModifiers}`);

const powerModifiers = 'function calculateBPModsChampions(gen, attacker, defender, move, field, desc, basePower, hasAteAbilityTypeChange, turnOrder, hit) {\n    var bpMods = [];';
replace(powerModifiers, `${powerModifiers}
    if (attacker.hasAbility('Toxic Boost') && attacker.hasStatus('psn', 'tox') && move.category === 'Physical') {
        bpMods.push(8192);
        desc.attackerAbility = attacker.ability;
    }`);

const hpBasedAttack = "        case 'Eruption':\n        case 'Water Spout':";
replace(hpBasedAttack, "        case 'Dragon Energy':\n" + hpBasedAttack);
const hardPress = "        case 'Hard Press':";
replace(hardPress, `        case 'Crush Grip':
            basePower = 100 * Math.floor((defender.curHP() * 4096) / defender.maxHP());
            basePower = Math.floor(Math.floor((120 * basePower + 2048 - 1) / 4096) / 100) || 1;
            desc.moveBP = basePower;
            break;
${hardPress}`);

if (patched !== source) writeFileSync(implementation, patched);
