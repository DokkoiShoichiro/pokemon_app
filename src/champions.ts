import { Generations, toID } from '@smogon/calc';
import speciesData from './champions-species.json' with { type: 'json' };

const championsBase = Generations.get(0);
const gen9 = Generations.get(9);
type Species = NonNullable<ReturnType<typeof championsBase.species.get>>;
type Catalog<T> = { get(id: ReturnType<typeof toID>): T | undefined; [Symbol.iterator](): IterableIterator<T> };

function extendCatalog<T extends { id: string }>(base: Catalog<T>, additions: T[]): Catalog<T> {
  const byId = new Map(additions.map(entry => [entry.id, entry]));
  return {
    get: id => byId.get(id) ?? base.get(id),
    *[Symbol.iterator]() {
      yield* base;
      yield* additions;
    },
  };
}

const species = Object.entries(speciesData).map(([id, data]) => ({ ...data, id, kind: 'Species' }) as Species);
const moves = ['Mist Ball', 'Luster Purge', 'Magma Storm', 'Crush Grip', 'Thunder Cage', 'Dragon Energy', 'Order Up']
  .map(name => gen9.moves.get(toID(name))!);
const megaStones = ['Latiasite', 'Latiosite', 'Heatranite', 'Tatsugirinite']
  .map(name => gen9.items.get(toID(name))!);

export const champions = {
  ...championsBase,
  species: extendCatalog(championsBase.species, species),
  moves: extendCatalog(championsBase.moves, moves),
  items: extendCatalog(championsBase.items, megaStones),
} satisfies typeof championsBase;
