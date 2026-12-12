import { calculate, Field, Move, Pokemon, toID, type StatID, type State } from '@smogon/calc';
import { getItemBoostType } from '@smogon/calc/dist/items.js';
import { champions } from './champions.ts';
import translations from './names.json' with { type: 'json' };
import speciesAbilities from './species-abilities.json' with { type: 'json' };

export const stats = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const;
export const statNames = { hp: 'HP', atk: '攻撃', def: '防御', spa: '特攻', spd: '特防', spe: '素早さ' };
export type Points = Record<StatID, number>;
export type DamageStat = 'atk' | 'spa' | 'def' | 'spd';
export type NatureSign = '+' | '0' | '-';
export type NatureAdjustment = { stat: DamageStat; sign: NatureSign };
export type Build = { label: string; species: string; nature: string; ability: string; item: string; points: Points };
export type BuildRecord = Build & { id: string; version: number };
export type SideState = {
  boosts: Partial<Points>;
  status: NonNullable<State.Pokemon['status']>;
  abilityOn: boolean;
  hp?: number;
  hpCondition?: 'half' | 'third';
};
export type Conditions = {
  attacker: SideState;
  defender: SideState;
  weather?: State.Field['weather'] | null;
  terrain?: State.Field['terrain'];
  critical: boolean;
  wall: boolean;
};

const labels: Record<string, string> = translations;
const abilityMap: Record<string, string[]> = speciesAbilities;
export const jp = (name: string) => labels[name] ?? name;
export const species: string[] = [...champions.species].map(x => x.name);
export const natures: string[] = [...champions.natures].map(x => x.name);
// Include the Choice items requested for matchup comparison as well as the snapshot's item list.
export const items: string[] = [...new Set([...Array.from(champions.items, x => x.name), 'Choice Band', 'Choice Specs'])].sort();
const megaByForm = new Map<string, { base: string; item: string }>();
const megaByBase = new Map<string, string[]>();
const speciesNames = new Set(species);
for (const item of champions.items) {
  for (const [base, form] of Object.entries(item.megaStone ?? {})) {
    if (!speciesNames.has(base) || !speciesNames.has(form)) continue;
    megaByForm.set(form, { base, item: item.name });
    const forms = megaByBase.get(base) ?? [];
    forms.push(form);
    megaByBase.set(base, forms);
  }
}

export const baseForm = (name: string) => megaByForm.get(name)?.base ?? name;
export const megaStoneFor = (name: string) => megaByForm.get(name)?.item;
export const megaFormsFor = (name: string): readonly string[] => megaByBase.get(baseForm(name)) ?? [];

const commonItems = [
  'Focus Sash', 'Choice Scarf', 'Choice Band', 'Choice Specs', 'Life Orb', 'Expert Belt', 'Assault Vest',
  'Sitrus Berry', 'Lum Berry', 'Leftovers', 'Rocky Helmet', 'Air Balloon', 'Light Clay', 'Mental Herb',
  'Eject Button', 'Red Card', 'White Herb',
];

export function rosterItemChoices(name: string) {
  const types = champions.species.get(toID(name))?.types;
  const available = items.filter(item => {
    const mega = champions.items.get(toID(item))?.megaStone;
    return !mega || Object.keys(mega).includes(name) || Object.values(mega).some(form => form === name);
  });
  const relevant = available.filter(item => {
    const type = getItemBoostType(item);
    return Boolean(champions.items.get(toID(item))?.megaStone) || (type && types?.includes(type)) ||
      (item === 'Light Ball' && name.includes('Pikachu'));
  });
  return { available, featured: [...commonItems.filter(item => available.includes(item)), ...relevant] };
}

export const abilitiesFor = (name: string) => abilityMap[name] ?? [];

const weatherAbilities: ReadonlyMap<string, NonNullable<State.Field['weather']>> = new Map([
  ['Drought', 'Sun'], ['Drizzle', 'Rain'], ['Sand Stream', 'Sand'], ['Snow Warning', 'Snow'],
]);

export function abilityWeather(attacker: string, defender?: string) {
  return weatherAbilities.get(attacker) ?? (defender ? weatherAbilities.get(defender) : undefined);
}

export const emptyPoints = (): Points => ({ hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 });
export const newBuild = (species = 'Garchomp'): Build => ({
  label: '', species, ability: abilitiesFor(species)[0] ?? '', nature: 'Serious', item: '', points: emptyPoints(),
});

export function battleForm(build: Build, form = build.species): Build {
  const base = baseForm(build.species);
  if (baseForm(form) !== base) form = build.species;
  const stone = megaStoneFor(form) ?? megaStoneFor(build.species);
  if (form === build.species && (!stone || stone === build.item)) return build;
  const abilities = abilitiesFor(form);
  return {
    ...build, species: form, item: stone ?? build.item,
    ability: abilities.includes(build.ability) ? build.ability : abilities[0] ?? '',
  };
}

export const defaultConditions = (): Conditions => ({
  attacker: { boosts: {}, status: '', abilityOn: false },
  defender: { boosts: {}, status: '', abilityOn: false },
  critical: false, wall: false,
});

export function validateBuild(build: Build) {
  if (!species.includes(build.species) || !natures.includes(build.nature)) return 'ポケモンと性格を選んでください。';
  if (!abilitiesFor(build.species).includes(build.ability)) return 'このフォルムの特性を選んでください。';
  if (build.item && !items.includes(build.item)) return '持ち物を選び直してください。';
  if (stats.some(stat => !Number.isInteger(build.points[stat]) || build.points[stat] < 0 || build.points[stat] > 32)) {
    return '能力ポイントは各能力に0〜32の整数を振れます。';
  }
  if (stats.reduce((total, stat) => total + build.points[stat], 0) > 66) return '能力ポイントの合計は66以下にしてください。';
  return '';
}

export function natureSign(name: string, stat: DamageStat): NatureSign {
  const nature = champions.natures.get(toID(name));
  if (nature?.plus === stat && nature.minus !== stat) return '+';
  if (nature?.minus === stat && nature.plus !== stat) return '-';
  return '0';
}

function pokemon(build: Build, side?: SideState, adjustment?: NatureAdjustment) {
  const options = {
    nature: build.nature, evs: build.points, ability: build.ability, item: build.item || undefined,
    status: side?.status || undefined, abilityOn: side?.abilityOn, boosts: side?.boosts,
  };
  // A calculator sign affects only the selected stat. The calculator clones Pokémon using their own generation.
  const gen = adjustment ? {
    ...champions,
    natures: {
      get(id: Parameters<typeof champions.natures.get>[0]) {
        const nature = champions.natures.get(id);
        return nature && {
          ...nature,
          plus: adjustment.sign === '+' ? adjustment.stat : undefined,
          minus: adjustment.sign === '-' ? adjustment.stat : undefined,
        };
      },
      [Symbol.iterator]: () => champions.natures[Symbol.iterator](),
    },
  } : champions;
  const full = new Pokemon(gen, build.species, options);
  if (side?.hp !== undefined && (!Number.isInteger(side.hp) || side.hp < 1 || side.hp > full.maxHP())) {
    throw new Error(`現在HPは1〜${full.maxHP()}で入力してください。`);
  }
  const hp = side?.hp ?? (side?.hpCondition && Math.floor(full.maxHP() / (side.hpCondition === 'half' ? 2 : 3)));
  return hp === undefined ? full : new Pokemon(gen, build.species, { ...options, curHP: Math.max(1, hp) });
}

export const actualStats = (build: Build, adjustment?: NatureAdjustment) => pokemon(build, undefined, adjustment).rawStats;

function moveStats(move: Partial<Pick<Move, 'category' | 'overrideDefensiveStat'>>) {
  const attacker = move.category === 'Physical' ? 'atk' : 'spa';
  const defender = move.overrideDefensiveStat === 'def' || attacker === 'atk' ? 'def' : 'spd';
  return { attacker, defender } as const;
}

export function damageStatsFor(name: string) {
  const move = champions.moves.get(toID(name));
  return move?.category && move.category !== 'Status' ? moveStats(move) : undefined;
}

const unsupportedMoves = new Set([
  'Beat Up', 'Bide', 'Counter', 'Comeuppance', 'Dragon Rage', 'Endeavor', 'Final Gambit', 'Fissure',
  'Fling', 'Guillotine', 'Horn Drill', 'Metal Burst', 'Mirror Coat', 'Natural Gift', 'Nature Power',
  'Night Shade', 'Psywave', 'Ruination', 'Seismic Toss', 'Sheer Cold', 'Sonic Boom', 'Super Fang',
  'Body Press', 'Foul Play', 'Shell Side Arm', 'Electro Ball', 'Gyro Ball', 'Payback', 'Spit Up',
  'Assurance', 'Avalanche', 'Echoed Voice', 'Fishious Rend', 'Last Respects', 'Rage Fist', 'Retaliate',
  'Revenge', 'Round', 'Trump Card', 'Bolt Beak', 'Pursuit', 'Stomping Tantrum', 'Magnitude',
]);
const unsupportedAbilities = new Set(['Analytic', 'Parental Bond', 'Disguise', 'Ice Face', 'Supreme Overlord', 'Rivalry']);
const unsupportedItems = new Set(['Metronome']);
const unsupportedReverseMoves = new Set(['Eruption', 'Water Spout', 'Dragon Energy', 'Flail', 'Reversal']);
const unboostedHeldItem = 'unboosted-held-item';
const itemMultipliers = new Map<string, number>([
  ...items.filter(name => getItemBoostType(name)).map(name => [name, 1.2] as const),
  ...items.filter(name => name.endsWith(' Gem')).map(name => [name, 1.3] as const),
  ['Muscle Band', 1.1], ['Wise Glasses', 1.1], ['Expert Belt', 1.2], ['Life Orb', 1.3],
  ['Choice Band', 1.5], ['Choice Specs', 1.5], ['Light Ball', 2],
]);

export function candidateItemLabel(name: string, move: string) {
  if (name === unboostedHeldItem) return '持ち物あり（×1）';
  if (!name) return `持ち物なし（×${move === 'Acrobatics' ? 2 : 1}）`;
  return `${jp(name)}（×${itemMultipliers.get(name) ?? 1}）`;
}

function makeMove(name: string, attacker: Build, critical: boolean) {
  return new Move(champions, name, { ability: attacker.ability, item: attacker.item, species: attacker.species, isCrit: critical });
}

export function moveError(name: string, reverse = false) {
  const info = champions.moves.get(toID(name));
  if (!info || info.category === 'Status') return '攻撃技を選んでください。';
  const move = new Move(champions, name);
  if (move.hits > 1 || info.multihit || unsupportedMoves.has(name) || (reverse && unsupportedReverseMoves.has(name))) {
    return `${jp(name)}はこの計算の対応範囲外です。`;
  }
  return '';
}

function buildError(build: Build) {
  if (unsupportedAbilities.has(build.ability)) return `特性「${jp(build.ability)}」はこの計算の対応範囲外です。`;
  if (unsupportedItems.has(build.item)) return `持ち物「${jp(build.item)}」はこの計算の対応範囲外です。`;
  return validateBuild(build);
}

type DamageNatures = { attacker?: NatureAdjustment; defender?: NatureAdjustment };

export function damageRolls(attacker: Build, defender: Build, name: string, conditions: Conditions, natures?: DamageNatures) {
  const error = moveError(name) || buildError(attacker) || buildError(defender);
  if (error) throw new Error(error);
  return runDamage(attacker, defender, name, conditions, natures);
}

function runDamage(attacker: Build, defender: Build, name: string, c: Conditions, natures?: DamageNatures) {
  const weather = c.weather === undefined ? abilityWeather(attacker.ability, defender.ability) : c.weather ?? undefined;
  const field = new Field({
    gameType: 'Singles', weather, terrain: c.terrain,
    defenderSide: { isReflect: c.wall, isLightScreen: c.wall },
  });
  const theDefender = pokemon(defender, c.defender, natures?.defender);
  const theAttacker = pokemon(attacker, c.attacker, natures?.attacker);
  const result = calculate(champions, theAttacker, theDefender, makeMove(name, attacker, c.critical), field);
  const raw = typeof result.damage === 'number' ? [result.damage] : result.damage;
  if (raw.some(value => typeof value !== 'number')) throw new Error('この組み合わせでは1回分のダメージを計算できません。');
  const rolls = raw as number[];
  const currentHP = theDefender.curHP();
  const maxHP = theDefender.maxHP();
  const full = currentHP === maxHP;
  const survives = result.defender.hasItem('Focus Sash') ||
    (result.defender.hasAbility('Sturdy') && !result.attacker.hasAbility('Mold Breaker'));
  const losses = rolls.map(roll => Math.min(roll, currentHP - (full && survives ? 1 : 0)));
  const { attacker: attackStat, defender: defenseStat } = moveStats(result.move);
  return {
    rolls, losses, currentHP, maxHP,
    appliedItem: result.rawDesc.attackerItem,
    activeItem: result.attacker.item,
    movePower: result.rawDesc.moveBP ?? result.move.bp,
    offense: { stat: attackStat, value: theAttacker.rawStats[attackStat] },
    defense: { stat: defenseStat, value: theDefender.rawStats[defenseStat] },
  } as const;
}

export function reverseItemChoices(opponent: string, ability: string, defender: Build | undefined, move: string, c: Conditions) {
  if (megaStoneFor(opponent) || !defender || moveError(move, true) || buildError(defender)) return [];
  const possible = (ability ? [ability] : abilitiesFor(opponent)).filter(name => !unsupportedAbilities.has(name));
  const candidates = [...itemMultipliers.keys()];
  const acrobatics = move === 'Acrobatics';
  if (acrobatics) candidates.push('Leftovers');
  const base = newBuild(opponent);
  return candidates.filter(item => possible.some(name => {
    try {
      const { appliedItem, activeItem } = runDamage({ ...base, ability: name, item }, defender, move, c);
      return appliedItem === item || (acrobatics && item === 'Leftovers' && activeItem === item);
    } catch {
      return false;
    }
  }));
}

export type Observation = { before: number; loss: number; fainted: boolean };
export type Match = {
  ability: string;
  items: string[];
  nature: '上昇' | '無補正' | '下降';
  points: number[];
  rolls: number[];
  matching: number;
};

export function summarizeItems(matches: Match[]) {
  type Variant = Pick<Match, 'ability' | 'nature' | 'matching'> & { total: number; points: Set<number> };
  const items = new Map<string, { points: Set<number>; variants: Map<string, Variant> }>();
  const sorted = (points: Set<number>) => [...points].sort((a, b) => a - b);
  for (const match of matches) {
    for (const name of match.items) {
      const item = items.get(name) ?? { points: new Set<number>(), variants: new Map<string, Variant>() };
      const total = match.rolls.length;
      const key = JSON.stringify([match.ability, match.nature, match.matching, total]);
      const variant = item.variants.get(key) ?? {
        ability: match.ability, nature: match.nature, matching: match.matching, total, points: new Set<number>(),
      };
      for (const point of match.points) {
        item.points.add(point);
        variant.points.add(point);
      }
      item.variants.set(key, variant);
      items.set(name, item);
    }
  }
  return [...items].sort(([a], [b]) => (itemMultipliers.get(a) ?? 1) - (itemMultipliers.get(b) ?? 1)).map(([name, item]) => ({
    name,
    points: sorted(item.points),
    variants: [...item.variants.values()].map(variant => ({ ...variant, points: sorted(variant.points) })),
  }));
}

export function reverseDamage(
  opponent: string, ability: string, item: string, defender: Build, move: string, conditions: Conditions,
  observed: Observation,
) {
  const error = moveError(move, true) || buildError(defender);
  if (error) throw new Error(error);
  if (!species.includes(opponent)) throw new Error('相手のポケモンを選んでください。');
  if (!Number.isInteger(observed.before) || !Number.isInteger(observed.loss) || observed.before < 1 ||
      observed.before > actualStats(defender).hp || observed.loss < 0 ||
      (observed.fainted ? observed.loss !== observed.before : observed.loss >= observed.before)) {
    throw new Error('攻撃前HPと減少量を確認してください。ひんしの場合は攻撃後HPを0にしてください。');
  }

  const possible = ability ? [ability] : abilitiesFor(opponent);
  if (!possible.length || possible.some(a => !abilitiesFor(opponent).includes(a))) throw new Error('相手の特性を選び直してください。');
  const stone = megaStoneFor(opponent);
  const heldItem = stone ?? item;
  if (heldItem !== '?' && heldItem && !items.includes(heldItem)) throw new Error('相手の持ち物を選び直してください。');
  const excluded = possible.filter(a => unsupportedAbilities.has(a));
  if (excluded.length === possible.length) throw new Error(`対応範囲外の特性です（${excluded.map(jp).join('、')}）。`);
  if (unsupportedItems.has(heldItem)) throw new Error(`対応範囲外の持ち物です（${jp(heldItem)}）。`);
  const unknownItem = heldItem === '?';
  // Acrobatics distinguishes an active held item from an empty item slot even without an item bonus.
  const acrobatics = move === 'Acrobatics';
  const neutralHeld = acrobatics ? ['Leftovers'] : [];
  const candidates = unknownItem
    ? ['', ...neutralHeld, ...[...itemMultipliers.keys()].filter(name => name !== 'Muscle Band')]
    : [heldItem];

  const matchMap = new Map<string, Match>();
  const stat: 'atk' | 'spa' = new Move(champions, move).category === 'Physical' ? 'atk' : 'spa';
  const categories = [
    { nature: '上昇', names: natures.filter(n => champions.natures.get(toID(n))?.plus === stat && champions.natures.get(toID(n))?.minus !== stat) },
    { nature: '無補正', names: natures.filter(n => {
      const effect = champions.natures.get(toID(n));
      return (effect?.plus === stat) === (effect?.minus === stat);
    }) },
    { nature: '下降', names: natures.filter(n => champions.natures.get(toID(n))?.minus === stat && champions.natures.get(toID(n))?.plus !== stat) },
  ] as const;
  const c = { ...conditions, defender: { ...conditions.defender, hp: observed.before } };

  for (const a of possible.filter(a => !excluded.includes(a))) {
    for (const { nature, names } of categories) {
      const profiles = new Map<string, { item: string; points: number[]; rolls: number[]; matching: number }>();
      for (const i of candidates) {
        const attacker = { ...newBuild(opponent), ability: a, item: i, nature: names[0] };
        for (let points = 0; points <= 32; points++) {
          attacker.points[stat] = points;
          const { rolls, losses, appliedItem, activeItem } = runDamage(attacker, defender, move, c);
          const boosting = itemMultipliers.has(i) && appliedItem === i;
          const neutralAcrobatics = acrobatics && i === 'Leftovers' && activeItem;
          if (unknownItem && i && !boosting && !neutralAcrobatics) continue;
          const hypothesis = stone ?? (boosting ? i : acrobatics && activeItem ? unboostedHeldItem : '');
          const matching = losses.filter(loss => loss === observed.loss).length;
          if (!matching) continue;
          const key = JSON.stringify([hypothesis, rolls, matching]);
          const profile = profiles.get(key);
          if (profile) profile.points.push(points);
          else profiles.set(key, { item: hypothesis, points: [points], rolls, matching });
        }
      }
      for (const profile of profiles.values()) {
        const { item: i, points, rolls, matching } = profile;
        const key = JSON.stringify([a, nature, points, rolls, matching]);
        const match = matchMap.get(key);
        if (match) match.items.push(i);
        else matchMap.set(key, { ability: a, items: [i], nature, points, rolls, matching });
      }
    }
  }
  const matches = [...matchMap.values()].sort((a, b) => b.matching - a.matching || a.points[0] - b.points[0]);
  return { stat, matches, excluded };
}
