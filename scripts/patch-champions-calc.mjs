import { readFileSync, writeFileSync } from 'node:fs';

const implementation = new URL(import.meta.resolve('@smogon/calc/dist/mechanics/champions.js'));
const source = readFileSync(implementation, 'utf8');
const choiceModifiers = `    if ((attacker.hasItem('Choice Band') && move.category === 'Physical') ||
        (attacker.hasItem('Choice Specs') && move.category === 'Special')) {
        atMods.push(6144);
        desc.attackerItem = attacker.item;
    }
`;

// @smogon/calc 0.12.0 lists these items in Champions but omits their Attack/Sp. Atk modifiers.
// Apply them in the engine's stat multiplier chain so it handles rounding with abilities and ranks.
if (!source.includes(choiceModifiers)) {
  const anchor = '    return atMods;\n}\nexports.calculateAtModsChampions = calculateAtModsChampions;';
  if (source.split(anchor).length !== 2) throw new Error('Champions damage engine changed. Review the Choice item modifiers.');
  writeFileSync(implementation, source.replace(anchor, choiceModifiers + anchor));
}
