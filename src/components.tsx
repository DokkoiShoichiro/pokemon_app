import { useId, useState, type ReactNode } from 'react';
import {
  abilitiesFor, actualStats, items, jp, natures, species, statNames, stats, type Build, type BuildRecord,
  type Conditions, type SideState,
} from './battle.ts';

export const total = (b: Build) => stats.reduce((sum, stat) => sum + b.points[stat], 0);
export const recordName = (record: BuildRecord) => `${jp(record.species)}${record.label ? ` / ${record.label}` : ''}`;

export function Panel({ title, subtitle, children, step }: {
  title: string; subtitle?: string; children: ReactNode; step?: string;
}) {
  return <section className="panel">
    <header className="panel-heading">{step && <span className="panel-icon" aria-hidden="true">{step}</span>}
      <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
    </header>
    {children}
  </section>;
}

export function Select({ label, value, onChange, children, disabled = false }: {
  label: string; value: string; onChange: (v: string) => void; children: ReactNode; disabled?: boolean;
}) {
  return <label className="field"><span>{label}</span>
    <select value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>{children}</select>
  </label>;
}

export function MoveSelect({ label, value, choices, onChange, empty = '覚える攻撃技がありません' }: {
  label: string; value: string; choices: string[]; onChange: (move: string) => void; empty?: string;
}) {
  const options = choices.map(move => ({ move, name: jp(move) }));
  options.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  return <Select label={label} value={value} onChange={onChange} disabled={!options.length}>
    <option value="" disabled>{options.length ? '覚える攻撃技を選択' : empty}</option>
    {options.map(({ move, name }) => <option key={move} value={move}>{name}</option>)}
  </Select>;
}

const speciesOptions = species.map(id => ({ id, name: jp(id), searchText: `${jp(id)} ${id}`.normalize('NFKC').toLowerCase() }))
  .sort((a, b) => a.name.localeCompare(b.name, 'ja'));

export function SpeciesSelect({ label, value, onChange }: {
  label: string; value: string; onChange: (name: string) => void;
}) {
  const [query, setQuery] = useState('');
  const searchText = query.trim().normalize('NFKC').toLowerCase();
  const filtered = speciesOptions.filter(option => option.searchText.includes(searchText));

  return <div className="species-select">
    <label className="field"><span>ポケモン名で絞り込む</span>
      <input type="search" value={query} placeholder="例 フライゴン" autoComplete="off"
        onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }}
        onChange={event => setQuery(event.target.value)} />
    </label>
    <Select label={label} value={value} onChange={name => { onChange(name); setQuery(''); }}>
      {!filtered.some(option => option.id === value) && <option value={value}>{jp(value)}</option>}
      {filtered.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </Select>
    {!filtered.length && <p className="note" role="status">検索に一致するポケモンがありません。</p>}
  </div>;
}

export function Search({ label, value, choices, onChange, empty, placeholder }: {
  label: string; value: string; choices: string[]; onChange: (v: string) => void; empty?: string; placeholder?: string;
}) {
  const id = useId();
  const [query, setQuery] = useState<string | null>(null);
  const searchText = query?.normalize('NFKC').toLowerCase();
  const matches = choices.filter(c => !searchText || `${jp(c)} ${c}`.normalize('NFKC').toLowerCase().includes(searchText));
  return <div className="field search" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setQuery(null);
  }}>
    <label htmlFor={id}>{label}</label>
    <input id={id} autoComplete="off" disabled={!choices.length} placeholder={placeholder ?? empty ?? '名前で検索'}
      value={query ?? (value && value !== '?' ? jp(value) : '')}
      aria-expanded={query !== null}
      onFocus={() => setQuery('')} onClick={() => setQuery(current => current ?? '')}
      onChange={e => setQuery(e.target.value)}
      onKeyDown={event => {
        if (event.key === 'Escape') setQuery(null);
        if (event.key === 'Enter' && query !== null && matches[0]) {
          event.preventDefault();
          onChange(matches[0]);
          setQuery(null);
        }
      }} />
    {query !== null && <div className="search-menu" onPointerDown={event => {
      // Safari can blur the input before a tapped option receives its click.
      if ((event.target as Element).closest('button')) event.preventDefault();
    }}>
      {empty && !query && <button type="button" onClick={() => { onChange(''); setQuery(null); }}>{empty}</button>}
      {matches.slice(0, 80).map(choice => <button key={choice} type="button" onClick={() => {
        onChange(choice);
        setQuery(null);
      }}>{jp(choice)}{jp(choice) !== choice && <small>{choice}</small>}</button>)}
      {!matches.length && <p>該当なし</p>}
    </div>}
  </div>;
}

export function NumberField({ label, value, onChange, min, max, placeholder }: {
  label: string; value: string | number; onChange: (v: string) => void; min: number; max?: number; placeholder?: string;
}) {
  return <label className="field"><span>{label}</span>
    <input type="number" inputMode={min < 0 ? 'text' : 'numeric'} min={min} max={max} step="1" value={value}
      placeholder={placeholder} onChange={event => onChange(event.target.value)} />
  </label>;
}

export function AbilitySelect({ name, ability, onChange, unknown = false }: {
  name: string; ability: string; onChange: (value: string) => void; unknown?: boolean;
}) {
  return <Select label="特性" value={ability} onChange={onChange}>
    {unknown && <option value="">不明（候補を比較）</option>}
    {abilitiesFor(name).map(a => <option key={a} value={a}>{jp(a)}</option>)}
  </Select>;
}

export function BuildSelect({ label, records, build, onChange }: {
  label: string; records: BuildRecord[]; build: BuildRecord | undefined; onChange: (id: string) => void;
}) {
  return <Select label={label} value={build?.id ?? ''} onChange={onChange}>
    {!records.length && <option value="">登録個体がありません</option>}
    {records.map(r => <option key={r.id} value={r.id}>{recordName(r)}</option>)}
  </Select>;
}

export function StatStrip({ build }: { build: Build }) {
  const values = actualStats(build);
  return <div className="stat-strip">{stats.map(stat => <div key={stat}>
    <span>{statNames[stat]}</span><strong>{values[stat]}</strong><small>+{build.points[stat]}</small>
  </div>)}</div>;
}

export function BuildFields({ build, onChange }: { build: Build; onChange: (value: Build) => void }) {
  const update = (patch: Partial<Build>) => onChange({ ...build, ...patch });
  return <>
    <div className="form-grid">
      <SpeciesSelect label="ポケモン・フォルム" value={build.species}
        onChange={name => update({ species: name, ability: abilitiesFor(name)[0] ?? '' })} />
      <label className="field"><span>育成メモ</span><input value={build.label} maxLength={60}
        placeholder="例 物理アタッカー" onChange={e => update({ label: e.target.value })} /></label>
      <Select label="性格" value={build.nature} onChange={nature => update({ nature })}>
        {natures.map(n => <option key={n} value={n}>{jp(n)}</option>)}
      </Select>
      <AbilitySelect name={build.species} ability={build.ability} onChange={ability => update({ ability })} />
      <Search label="持ち物" value={build.item} choices={items} empty="持ち物なし" onChange={item => update({ item })} />
    </div>
    <div className="section-label"><h3>能力ポイント</h3><span className={total(build) > 66 ? 'error-text' : ''}>{total(build)} / 66</span></div>
    <div className="point-grid">{stats.map(stat => <NumberField key={stat} label={statNames[stat]} value={build.points[stat]}
      min={0} max={32} onChange={v => update({ points: { ...build.points, [stat]: Number(v) } })} />)}</div>
    <StatStrip build={build} />
  </>;
}

const weather = { '': 'なし', Sun: '晴れ', Rain: '雨', Sand: 'すなあらし', Snow: '雪' };
const terrain = { '': 'なし', Electric: 'エレキ', Grassy: 'グラス', Misty: 'ミスト', Psychic: 'サイコ' };
const statuses = { '': 'なし', brn: 'やけど', par: 'まひ', psn: 'どく', tox: 'もうどく', slp: 'ねむり', frz: 'こおり' };

function Options({ choices }: { choices: Record<string, string> }) {
  return <>{Object.entries(choices).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</>;
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="toggle"><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />{label}</label>;
}

export function BattleConditions({ value, onChange, reverse, defenderMax, attackerMax }: {
  value: Conditions; onChange: (v: Conditions) => void; reverse: boolean; defenderMax?: number; attackerMax?: number;
}) {
  const update = (patch: Partial<Conditions>) => onChange({ ...value, ...patch });
  const side = (key: 'attacker' | 'defender', patch: Partial<SideState>) => update({ [key]: { ...value[key], ...patch } });
  return <details className="conditions">
    <summary>対戦条件 <span>天候・急所・特性の発動など</span></summary>
    <div className="form-grid conditions-body">
      <p className="note wide">技が当たる時点の天候を指定してください。能力ランクは「いかく」などの登場時の特性で補正される前の値を入力します。</p>
      <Select label="天候" value={value.weather ?? ''} onChange={v => update({ weather: (v || undefined) as Conditions['weather'] })}>
        <Options choices={weather} />
      </Select>
      <Select label="フィールド" value={value.terrain ?? ''} onChange={v => update({ terrain: (v || undefined) as Conditions['terrain'] })}>
        <Options choices={terrain} />
      </Select>
      <div className="wide toggles">
        <Toggle label="急所" checked={value.critical} onChange={critical => update({ critical })} />
        <Toggle label="リフレクター" checked={value.reflect} onChange={reflect => update({ reflect })} />
        <Toggle label="ひかりのかべ" checked={value.lightScreen} onChange={lightScreen => update({ lightScreen })} />
        <Toggle label="オーロラベール" checked={value.auroraVeil} onChange={auroraVeil => update({ auroraVeil })} />
      </div>
      {(['attacker', 'defender'] as const).map(key => {
        const title = key === 'attacker' ? '攻撃側' : '防御側';
        const max = key === 'attacker' ? attackerMax : defenderMax;
        return <fieldset key={key}><legend>{title}</legend>
          <Select label="状態異常" value={value[key].status} onChange={v => side(key, { status: v as SideState['status'] })}>
            <Options choices={statuses} />
          </Select>
          {reverse && key === 'attacker' ? <Select label="相手のHP条件" value={value.attacker.hpCondition ?? ''}
            onChange={v => side(key, { hpCondition: (v || undefined) as SideState['hpCondition'] })}>
            <option value="">満タン</option><option value="half">最大HPの1/2</option><option value="third">最大HPの1/3以下</option>
          </Select> : (!reverse && <NumberField label="現在HP" value={value[key].hp ?? ''} min={1} max={max}
            placeholder={max ? `満タン（${max}）` : '満タン'} onChange={v => side(key, { hp: v ? Number(v) : undefined })} />)}
          <Toggle label="条件付き特性が発動済み" checked={value[key].abilityOn} onChange={abilityOn => side(key, { abilityOn })} />
          <div className="rank-grid">{stats.filter(s => s !== 'hp').map(stat => <Select key={stat} label={`${statNames[stat]}ランク`}
            value={String(value[key].boosts[stat] ?? 0)} onChange={v => side(key, { boosts: { ...value[key].boosts, [stat]: Number(v) } })}>
            {Array.from({ length: 13 }, (_, n) => n - 6).map(rank => <option key={rank} value={rank}>{rank > 0 ? '+' : ''}{rank}</option>)}
          </Select>)}</div>
        </fieldset>;
      })}
    </div>
  </details>;
}
