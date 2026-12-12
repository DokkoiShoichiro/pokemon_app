import { useId, useRef, useState, type ReactNode } from 'react';
import {
  abilitiesFor, abilityWeather, actualStats, baseForm, jp, megaFormsFor, megaStoneFor, natures, rosterItemChoices, species, statNames, stats, type Build, type BuildRecord,
  type Conditions, type NatureAdjustment, type NatureSign, type SideState,
} from './battle.ts';

export const total = (b: Build) => stats.reduce((sum, stat) => sum + b.points[stat], 0);
export const recordName = (record: BuildRecord) => `${jp(baseForm(record.species))}${record.label ? ` / ${record.label}` : ''}`;

export function Panel({ title, subtitle, children, step, id, className }: {
  title: string; subtitle?: string; children: ReactNode; step?: string; id?: string; className?: string;
}) {
  return <section id={id} className={className ? `panel ${className}` : 'panel'}>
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

export const normalizeSearch = (text: string) => text.normalize('NFKC').toLowerCase()
  .replace(/[ァ-ヶ]/g, kana => String.fromCharCode(kana.charCodeAt(0) - 0x60));
type PickerOption = { id: string; name: string };

function PickerSheet({ label, value, name, placeholder, query, options, onSearch, onSelect }: {
  label: string; value: string; name: string; placeholder: string; query: string; options: PickerOption[];
  onSearch: (query: string) => void; onSelect: (id: string) => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  function select(id: string) {
    dialog.current?.close();
    onSelect(id);
  }
  return <div className="mobile-picker">
    <div className="field">
      <span id={`${title}-label`}>{label}</span>
      <button type="button" className="picker-trigger" aria-haspopup="dialog" aria-labelledby={`${title}-label ${title}-value`}
        onClick={() => { dialog.current?.showModal?.(); setOpen(true); }}>
        <span id={`${title}-value`}>{name}</span><span className="picker-chevron" aria-hidden="true" />
      </button>
    </div>
    <dialog ref={dialog} className="picker-sheet" aria-labelledby={title} onClose={() => setOpen(false)}>
      <div className="picker-inner">
        <header><h2 id={title}>{label}</h2><button className="secondary" type="button" onClick={() => dialog.current?.close()}>閉じる</button></header>
        <label className="field"><span>名前で検索</span>
          <input type="search" placeholder={placeholder} value={query} autoComplete="off" onChange={event => onSearch(event.target.value)}
            onKeyDown={event => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (options.length === 1) select(options[0].id);
            }} />
        </label>
        <div className="picker-options" aria-label="検索結果">
          {open && (options.length ? options.map(option => <button type="button" key={option.id}
            aria-pressed={option.id === value} onClick={() => select(option.id)}>{option.name}</button>)
            : <p className="note" role="status">一致する候補がありません。</p>)}
        </div>
      </div>
    </dialog>
  </div>;
}

const speciesOptions = species.filter(id => !megaStoneFor(id)).map(id => ({ id, name: jp(id),
  searchText: normalizeSearch([id, ...megaFormsFor(id)].map(name => `${jp(name)} ${name}`).join(' ')),
}))
  .sort((a, b) => a.name.localeCompare(b.name, 'ja'));

export function SpeciesSelect({ label, value, onChange }: {
  label: string; value: string; onChange: (name: string) => void;
}) {
  const [query, setQuery] = useState('');
  const base = baseForm(value);
  const searchText = normalizeSearch(query.trim());
  const filtered = speciesOptions.filter(option => option.searchText.includes(searchText));
  const sheetOptions = searchText ? filtered : [{ id: base, name: jp(base) }, ...filtered.filter(option => option.id !== base)];
  function select(name: string) { onChange(name); setQuery(''); }

  return <>
    <div className="filter-select desktop-picker">
      <label className="field"><span>ポケモン名で絞り込む</span>
        <input type="search" value={query} placeholder="例 フライゴン" autoComplete="off"
          onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }}
          onChange={event => setQuery(event.target.value)} />
      </label>
      <Select label={label} value={base} onChange={select}>
        {!filtered.some(option => option.id === base) && <option value={base}>{jp(base)}</option>}
        {filtered.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </Select>
      {!filtered.length && <p className="note" role="status">検索に一致するポケモンがありません。</p>}
    </div>
    <PickerSheet label={label} value={base} name={jp(base)} placeholder="例 フライゴン"
      query={query} options={sheetOptions} onSearch={setQuery} onSelect={select} />
  </>;
}

export function MegaToggle({ value, onChange }: { value: string; onChange: (form: string) => void }) {
  const forms = megaFormsFor(value);
  if (!forms.length) return null;
  return <div className="mega-toggle">
    {forms.map(form => <button type="button" className="secondary" key={form} aria-pressed={form === value}
      onClick={() => onChange(form === value ? baseForm(value) : form)}>
      メガ{form.match(/-Mega-([XYZ])$/)?.[1]}
    </button>)}
    {megaStoneFor(value) && <span>{jp(value)}</span>}
  </div>;
}

function RosterItemSelect({ speciesName, value, onChange }: {
  speciesName: string; value: string; onChange: (item: string) => void;
}) {
  const [query, setQuery] = useState('');
  const searchText = normalizeSearch(query.trim());
  const { available, featured } = rosterItemChoices(speciesName);
  const choices = searchText ? available.filter(item => normalizeSearch(`${jp(item)} ${item}`).includes(searchText)) : featured;
  const sheetChoices = searchText ? choices : ['', ...(value && !choices.includes(value) ? [value] : []), ...choices];
  function select(item: string) { onChange(item); setQuery(''); }

  return <>
    <div className="filter-select desktop-picker">
      <Select label="持ち物" value={value} onChange={select}>
        <option value="">持ち物なし</option>
        {value && !choices.includes(value) && <option value={value}>{jp(value)}</option>}
        {choices.map(item => <option key={item} value={item}>{jp(item)}</option>)}
      </Select>
      <label className="field"><span>持ち物を名前で探す</span>
        <input type="search" value={query} placeholder="例 オボンのみ" autoComplete="off"
          onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }}
          onChange={event => setQuery(event.target.value)} />
      </label>
      {searchText && !choices.length && <p className="note" role="status">一致する持ち物がありません。</p>}
    </div>
    <PickerSheet label="持ち物" value={value} name={value ? jp(value) : '持ち物なし'} placeholder="例 オボンのみ"
      query={query} options={sheetChoices.map(id => ({ id, name: id ? jp(id) : '持ち物なし' }))}
      onSearch={setQuery} onSelect={select} />
  </>;
}

export function NumberField({ label, value, onChange, min, max, placeholder }: {
  label: string; value: string | number; onChange: (v: string) => void; min: number; max?: number; placeholder?: string;
}) {
  return <label className="field"><span>{label}</span>
    <input type="number" inputMode={min < 0 ? 'text' : 'numeric'} min={min} max={max} step="1" value={value}
      placeholder={placeholder} onChange={event => onChange(event.target.value)} />
  </label>;
}

export function AbilitySelect({ name, ability, onChange, unknown = false, disabled = false }: {
  name: string; ability: string; onChange: (value: string) => void; unknown?: boolean; disabled?: boolean;
}) {
  return <Select label="特性" value={ability} onChange={onChange} disabled={disabled}>
    {unknown && <option value="">不明（比較）</option>}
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

export function StatStrip({ build, nature }: { build: Build; nature?: NatureAdjustment }) {
  const values = actualStats(build, nature);
  return <div className="stat-strip">{stats.map(stat => <div key={stat}>
    <span>{statNames[stat]}</span><strong>{values[stat]}</strong><small>+{build.points[stat]}</small>
  </div>)}</div>;
}

type BuildFieldsProps = { build: Build; onChange: (value: Build) => void };

export function BuildSpeciesSelect({ build, onChange, preferWeather = false }: BuildFieldsProps & { preferWeather?: boolean }) {
  return <SpeciesSelect label="ポケモン・フォルム" value={build.species}
    onChange={name => {
      const abilities = abilitiesFor(name);
      const weatherAbility = preferWeather ? abilities.find(ability => abilityWeather(ability)) : undefined;
      onChange({
        ...build,
        species: name,
        ability: weatherAbility ?? abilities[0] ?? '',
        item: rosterItemChoices(name).available.includes(build.item) ? build.item : '',
      });
    }} />;
}

export function BuildModifiers({ build, onChange, preview, onMegaAbilityChange }: BuildFieldsProps & {
  preview?: Build; onMegaAbilityChange?: (ability: string) => void;
}) {
  const current = preview ?? build;
  const mega = current.species !== build.species;
  return <>
    <AbilitySelect name={current.species} ability={current.ability} disabled={mega && !onMegaAbilityChange}
      onChange={ability => mega ? onMegaAbilityChange?.(ability) : onChange({ ...build, ability })} />
    {mega ? <label className="field"><span>持ち物</span><input readOnly value={jp(current.item)} /></label>
      : <RosterItemSelect key={build.species} speciesName={build.species} value={build.item}
        onChange={item => onChange({ ...build, item })} />}
  </>;
}

export function BuildPoints({ build, onChange, preview, nature, showStats = true }: BuildFieldsProps & {
  preview?: Build; nature?: NatureAdjustment; showStats?: boolean;
}) {
  return <>
    <div className="section-label"><h3>能力ポイント</h3><span className={total(build) > 66 ? 'error-text' : ''}>{total(build)} / 66</span></div>
    <div className="point-grid">{stats.map(stat => <NumberField key={stat} label={statNames[stat]} value={build.points[stat]}
      min={0} max={32} onChange={v => onChange({ ...build, points: { ...build.points, [stat]: Number(v) } })} />)}</div>
    {showStats && <StatStrip build={preview ?? build} nature={nature} />}
  </>;
}

export function BuildFields({ build, onChange, preview, onMegaChange }: BuildFieldsProps & {
  preview: Build; onMegaChange: (form: string) => void;
}) {
  return <>
    <div className="form-grid">
      <div className="filter-select">
        <BuildSpeciesSelect build={build} onChange={onChange} />
        <MegaToggle value={preview.species} onChange={onMegaChange} />
      </div>
      <label className="field"><span>育成メモ</span><input value={build.label} maxLength={60}
        placeholder="例 物理アタッカー" onChange={e => onChange({ ...build, label: e.target.value })} /></label>
      <Select label="性格" value={build.nature} onChange={nature => onChange({ ...build, nature })}>
        {natures.map(n => <option key={n} value={n}>{jp(n)}</option>)}
      </Select>
      <BuildModifiers build={build} preview={preview} onChange={onChange} />
    </div>
    <BuildPoints build={build} preview={preview} onChange={onChange} />
  </>;
}

const natureLabels = { '+': '＋', '0': 'なし', '-': '−' } as const;
const natureStyles = { '+': '上昇', '0': '無補正', '-': '下降' } as const;

export function DamageNature({ value, onChange }: { value: NatureAdjustment; onChange?: (sign: NatureSign) => void }) {
  const label = `${statNames[value.stat]}の性格補正`;
  return <div className="damage-nature">
    <span>{label}</span>
    {onChange ? <div className="segmented" role="group" aria-label={label}>
      {(['+', '0', '-'] as const).map(sign => <button type="button" key={sign} aria-pressed={value.sign === sign}
        data-nature={natureStyles[sign]} onClick={() => onChange(sign)}>{natureLabels[sign]}</button>)}
    </div> : <strong className="nature-sign" data-nature={natureStyles[value.sign]}>{natureLabels[value.sign]}</strong>}
  </div>;
}

const weather: Record<string, string> = { '': 'なし', Sun: '晴れ', Rain: '雨', Sand: 'すなあらし', Snow: '雪' };
const terrain = { '': 'なし', Electric: 'エレキ', Grassy: 'グラス', Misty: 'ミスト', Psychic: 'サイコ' };
const otherStatuses = { '': 'なし', par: 'まひ', psn: 'どく', tox: 'もうどく', slp: 'ねむり', frz: 'こおり' };
const statuses = { ...otherStatuses, brn: 'やけど' };
const rankedStats = stats.filter(stat => stat !== 'hp');
const ranks = Array.from({ length: 13 }, (_, n) => n - 6);

export function RankSelect({ stat, value, onChange }: {
  stat: typeof rankedStats[number]; value?: number; onChange: (rank: number) => void;
}) {
  return <Select label={`${statNames[stat]}ランク`} value={String(value ?? 0)} onChange={v => onChange(Number(v))}>
    {ranks.map(rank => <option key={rank} value={rank}>{rank > 0 ? '+' : ''}{rank}</option>)}
  </Select>;
}

function Options({ choices }: { choices: Record<string, string> }) {
  return <>{Object.entries(choices).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</>;
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="toggle"><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />{label}</label>;
}

export function BattleConditions({ value, onChange, reverse, attackerAbilities, defenderAbility }: {
  value: Conditions; onChange: (v: Conditions) => void; reverse: boolean;
  attackerAbilities: readonly string[]; defenderAbility?: string;
}) {
  const update = (patch: Partial<Conditions>) => onChange({ ...value, ...patch });
  const side = (key: 'attacker' | 'defender', patch: Partial<SideState>) => update({ [key]: { ...value[key], ...patch } });
  const sides = ['attacker', 'defender'] as const;
  const sideNames = { attacker: '攻撃側', defender: '防御側' };
  const possibleWeather = new Set((attackerAbilities.length ? attackerAbilities : [''])
    .map(ability => abilityWeather(ability, defenderAbility)));
  const autoWeather = possibleWeather.size === 1 ? weather[possibleWeather.values().next().value ?? ''] : '相手の特性を比較';
  const burned = value.attacker.status === 'brn';
  const field = <>
    <Select label="天候" value={value.weather === undefined ? 'auto' : value.weather ?? ''}
      onChange={v => update({ weather: v === 'auto' ? undefined : (v || null) as Conditions['weather'] })}>
      <option value="auto">自動（{autoWeather}）</option>
      <Options choices={weather} />
    </Select>
    <Select label="フィールド" value={value.terrain ?? ''} onChange={v => update({ terrain: (v || undefined) as Conditions['terrain'] })}>
      <Options choices={terrain} />
    </Select>
    <div className="wide toggles">
      <Toggle label="急所" checked={value.critical} onChange={critical => update({ critical })} />
      <Toggle label="壁" checked={value.wall} onChange={wall => update({ wall })} />
      <Toggle label="攻撃側がやけど" checked={burned} onChange={on => side('attacker', { status: on ? 'brn' : '' })} />
    </div>
  </>;
  if (!reverse) return <div className="form-grid">{field}</div>;
  return <details className="conditions">
    <summary>対戦条件 <span>天候・能力ランク・急所など</span></summary>
    <div className="form-grid conditions-body">
      {field}
      <p className="note wide">能力ランクは「いかく」など登場時の特性がかかる前の値を指定します。</p>
      {sides.map(key => <fieldset key={key}><legend>{sideNames[key]}</legend>
        <Select label="状態異常" value={key === 'attacker' && burned ? '' : value[key].status}
          onChange={v => side(key, { status: v as SideState['status'] })} disabled={key === 'attacker' && burned}>
          <Options choices={key === 'attacker' ? otherStatuses : statuses} />
        </Select>
        {key === 'attacker' && <Select label="相手のHP条件" value={value.attacker.hpCondition ?? ''}
          onChange={v => side(key, { hpCondition: (v || undefined) as SideState['hpCondition'] })}>
          <option value="">満タン</option><option value="half">最大HPの1/2</option><option value="third">最大HPの1/3以下</option>
        </Select>}
        <Toggle label="条件付き特性が発動済み" checked={value[key].abilityOn} onChange={abilityOn => side(key, { abilityOn })} />
        <div className="rank-grid">{rankedStats.map(stat => <RankSelect key={stat} stat={stat} value={value[key].boosts[stat]}
          onChange={rank => side(key, { boosts: { ...value[key].boosts, [stat]: rank } })} />)}</div>
      </fieldset>)}
    </div>
  </details>;
}
