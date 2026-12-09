import { toID } from '@smogon/calc';
import { champions } from './champions.ts';
import learnsets from './learnsets.json' with { type: 'json' };

const attacks = new Map<string, string[]>(Object.entries(learnsets));
const moveNames = new Map<string, string>(Array.from(champions.moves, move => [move.id, move.name]));

export function learnedAttacks(species?: string): string[] {
  return (attacks.get(toID(species ?? '')) ?? []).map(id => moveNames.get(id)!);
}
