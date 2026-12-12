import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode, type SetStateAction } from 'react';
import { createRoot } from 'react-dom/client';
import type { Session } from '@supabase/supabase-js';
import {
  abilitiesFor, actualStats, baseForm, battleForm, candidateItemLabel, damageRolls, damageStatsFor, defaultConditions, jp,
  megaStoneFor, natureSign, newBuild, reverseDamage, reverseItemChoices, statNames, stats,
  summarizeItems, validateBuild, type Build, type BuildRecord, type DamageStat, type NatureAdjustment, type NatureSign,
} from './battle.ts';
import {
  AbilitySelect, BattleConditions, BuildFields, BuildModifiers, BuildPoints, BuildSelect, BuildSpeciesSelect, DamageNature, MegaToggle, MoveSelect,
  NumberField, Panel, RankSelect, Select, SpeciesSelect, StatStrip, normalizeSearch, recordName,
} from './components.tsx';
import { guestRecords, loadCloud, removeCloud, saveCloud, saveGuest, supabase } from './storage.ts';
import { learnedAttacks } from './learnsets.ts';
import ReverseWorker from './reverse.worker.ts?worker';
import './style.css';

type Tab = 'reverse' | 'forward' | 'roster';
const mobileLayout = '(max-width: 790px)';
const tabs: { id: Tab; label: string; icon: string }[] = [
  { id: 'reverse', label: '被ダメージ逆算', icon: '⌕' },
  { id: 'forward', label: 'ダメージ計算', icon: '↗' },
  { id: 'roster', label: '育成個体', icon: '▤' },
];

const message = (error: unknown) => typeof error === 'object' && error && 'message' in error
  ? String(error.message) : '処理に失敗しました。';

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    document.getElementById('startup-status')?.remove();
    const sub = supabase?.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === 'SIGNED_IN') setError('');
    }).data.subscription;
    const redirectError = new URLSearchParams(location.hash.slice(1)).get('error_description');
    if (redirectError) setError('ログインできませんでした。もう一度お試しください。');
    return () => sub?.unsubscribe();
  }, []);

  async function auth() {
    setError('');
    try {
      if (!supabase) throw new Error('Googleログインにはサーバー設定が必要です。');
      const response = session
        ? await supabase.auth.signOut()
        : await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: new URL(import.meta.env.BASE_URL, location.href).href },
        });
      if (response.error) throw response.error;
    } catch (err) {
      setError(message(err));
    }
  }

  return <>
    <header className="masthead">
      <div className="masthead-inner">
        <div className="brand"><span className="brand-icon" aria-hidden="true">✦</span>
          <div><strong>対戦ラボ</strong><span>POKÉMON CHAMPIONS</span></div>
        </div>
        <div className="account"><span className="account-status"><i />{session ? '同期オン' : 'ローカル保存'}</span>
          <button type="button" className="secondary login" onClick={auth}>{session ? 'ログアウト' : 'Googleでログイン'}</button>
        </div>
      </div>
    </header>
    {error && <div className="shell auth-error"><p className="alert" role="alert">{error}</p></div>}
    <Workspace key={session?.user.id ?? 'guest'} signedIn={Boolean(session)} />
  </>;
}

function Workspace({ signedIn }: { signedIn: boolean }) {
  const [tab, setTab] = useState<Tab>('reverse');
  const scrollPositions = useRef<Partial<Record<Tab, number>>>({});
  useLayoutEffect(() => { window.scrollTo(0, scrollPositions.current[tab] ?? 0); }, [tab]);
  function changeTab(next: Tab) {
    if (next === tab) return;
    scrollPositions.current[tab] = window.scrollY;
    setTab(next);
  }
  const [guest] = useState(() => signedIn ? null : guestRecords());
  const [records, setRecords] = useState<BuildRecord[]>(() => guest?.records ?? []);
  const [syncError, setSyncError] = useState('');
  const syncRevision = useRef(0);
  function updateRecords(change: SetStateAction<BuildRecord[]>) {
    syncRevision.current++;
    setRecords(change);
  }
  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    const refresh = () => {
      const revision = ++syncRevision.current;
      return loadCloud().then(next => {
        if (active && revision === syncRevision.current) { setRecords(next); setSyncError(''); }
      }).catch(() => {
        if (active && revision === syncRevision.current) setSyncError('同期データを取得できません。接続を確認してください。');
      });
    };
    void refresh();
    window.addEventListener('focus', refresh);
    return () => { active = false; window.removeEventListener('focus', refresh); };
  }, [signedIn]);

  const heading = {
    reverse: ['被ダメージ逆算', '実際に受けたダメージから、相手の育成と持ち物の候補を絞り込みます。'],
    forward: ['ダメージ計算', '攻撃側と防御側を指定して、ダメージ範囲を確認します。'],
    roster: ['育成個体', '配分ごとに個体を保存して、逆算とダメージ計算に呼び出せます。'],
  }[tab];

  return <main className="shell">
    <nav className="navigation" aria-label="機能">{tabs.map(t => <button key={t.id} type="button"
      aria-controls={`${t.id}-view`} aria-current={t.id === tab ? 'page' : undefined} onClick={() => changeTab(t.id)}>
      <b aria-hidden="true">{t.icon}</b>{t.label}
    </button>)}</nav>
    <div className="page-heading">
      <div><h1>{heading[0]}</h1><p>{heading[1]}</p></div>
      <span className="format"><i /> シングル / Lv.50</span>
    </div>
    {(syncError || guest?.warning) && <p className="alert" role="alert">{syncError || guest?.warning}</p>}
    <div id="reverse-view" hidden={tab !== 'reverse'}><Reverse records={records} /></div>
    <div id="forward-view" hidden={tab !== 'forward'}><Forward records={records} /></div>
    <div id="roster-view" hidden={tab !== 'roster'}><Roster records={records} update={updateRecords} signedIn={signedIn} /></div>
    <footer><span>対戦ラボ</span><span>非公式の対戦分析ツール</span></footer>
  </main>;
}

function abbreviate(values: number[]) {
  const ranges: string[] = [];
  for (let i = 0; i < values.length;) {
    const first = values[i];
    let last = first;
    i++;
    while (values[i] === last + 1) last = values[i++];
    ranges.push(first === last ? String(first) : `${first}〜${last}`);
  }
  return ranges.join('、');
}

const natureSigns = { 上昇: '+', 無補正: '0', 下降: '-' } as const;
const rollPercent = new Intl.NumberFormat('ja-JP', { style: 'percent', maximumFractionDigits: 2 });

function Candidate({ item, stat, move }: { item: ReturnType<typeof summarizeItems>[number]; stat: string; move: string }) {
  return <details className="candidate">
    <summary><strong>{candidateItemLabel(item.name, move)}</strong>
      <span>{stat}振り {abbreviate(item.points)} pt</span>
    </summary>
    <div className="candidate-body">
      {item.variants.map(variant => <div className="candidate-variant"
        key={`${variant.ability}:${variant.nature}:${variant.matching}/${variant.total}`}>
        <div className="candidate-condition"><strong>{jp(variant.ability)}</strong>
          <span className="nature-sign" data-nature={variant.nature}>性格補正{natureSigns[variant.nature]}</span>
        </div>
        <div className="candidate-outcome"><span>{stat}振り {abbreviate(variant.points)} pt</span>
          <span className="candidate-odds">一致率 <strong>{rollPercent.format(variant.matching / variant.total)}</strong>
            <small> ({variant.matching}/{variant.total})</small></span>
        </div>
      </div>)}
    </div>
  </details>;
}

function EmptyResult({ forward = false }: { forward?: boolean }) {
  return <div className="empty-result">
    {forward ? <strong>攻撃技を選んでください</strong>
      : <p>攻撃と実測したHPを入力して、候補を絞り込んでください。</p>}
  </div>;
}

function Reverse({ records }: { records: BuildRecord[] }) {
  const [id, setId] = useState('');
  const [defenseForm, setDefenseForm] = useState<string>();
  const [showDefenseStats, setShowDefenseStats] = useState(false);
  const defenseRecord = records.find(r => r.id === id) ?? records[0];
  const defender = useMemo(() => defenseRecord && battleForm(defenseRecord, defenseForm), [defenseRecord, defenseForm]);
  const max = defender ? actualStats(defender).hp : undefined;
  const [opponent, setOpponent] = useState('Dragonite');
  const [ability, setAbility] = useState('');
  const [item, setItem] = useState('?');
  const stone = megaStoneFor(opponent);
  const [move, setMove] = useState('Earthquake');
  const learnedMoves = learnedAttacks(opponent);
  const [mode, setMode] = useState<'hp' | 'loss'>('hp');
  const [before, setBefore] = useState('');
  const [after, setAfter] = useState('');
  const [loss, setLoss] = useState('');
  const [conditions, setConditions] = useState(defaultConditions);
  const hp = Number(before);
  const itemChoices = useMemo(() => reverseItemChoices(opponent, ability, defender, move, {
    ...conditions,
    defender: { ...conditions.defender, hp: Number.isInteger(hp) && hp >= 1 && hp <= (max ?? 0) ? hp : undefined },
  }), [opponent, ability, defender, move, conditions, hp, max]);
  const [result, setResult] = useState<ReturnType<typeof reverseDamage>>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const candidates = useMemo(() => result ? summarizeItems(result.matches) : [], [result]);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);

  const clear = useCallback(() => {
    worker.current?.terminate();
    worker.current = null;
    setBusy(false);
    setResult(undefined);
    setError('');
  }, []);
  useEffect(() => { clear(); }, [clear, defenseRecord?.id, defenseRecord?.version]);
  useEffect(() => {
    if ((!result && !error) || !matchMedia(mobileLayout).matches) return;
    const panel = document.getElementById('reverse-result');
    if (panel?.getClientRects().length) panel.scrollIntoView({ block: 'start' });
  }, [result, error]);

  function changeOpponent(name: string, samePokemon: boolean) {
    clear(); setOpponent(name);
    if (!samePokemon || !abilitiesFor(name).includes(ability)) setAbility('');
    if (!samePokemon) setItem('?');
    if (!learnedAttacks(name).includes(move)) setMove('');
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    clear();
    if (!defender || max === undefined) { setError('受けた育成個体を登録してください。'); return; }
    if (!learnedMoves.includes(move)) { setError('相手が覚える攻撃技を選んでください。'); return; }
    if (!(mode === 'hp' ? after : loss)) { setError('攻撃後HPまたは減少量を入力してください。'); return; }
    const start = before ? Number(before) : max;
    const end = mode === 'hp' ? Number(after) : start - Number(loss);
    if (end === 0 && !before) { setError('ひんしの場合は攻撃前HPを入力してください。'); return; }
    const args: Parameters<typeof reverseDamage> = [opponent, ability, item, defender, move, conditions,
      { before: start, loss: start - end, fainted: end === 0 }];
    function finish(data: { result?: ReturnType<typeof reverseDamage>; error?: string }) {
      worker.current?.terminate();
      worker.current = null;
      setResult(data.result);
      setError(data.error ?? '');
      setBusy(false);
    }
    function calculateOnPage() {
      try { finish({ result: reverseDamage(...args) }); }
      catch (err) { finish({ error: message(err) }); }
    }
    setBusy(true);
    try {
      const calcWorker = new ReverseWorker();
      worker.current = calcWorker;
      calcWorker.onmessage = event => finish(event.data);
      calcWorker.onerror = event => { event.preventDefault(); calculateOnPage(); };
      calcWorker.postMessage(args);
    } catch {
      calculateOnPage();
    }
  }

  return <div className="workbench">
    <form className="stack" onSubmit={submit}>
      <Panel title="受けたポケモン" step="↓">
        <BuildSelect label="自分の育成個体" records={records} build={defenseRecord} onChange={next => {
          clear(); setId(next); setDefenseForm(undefined); setBefore(''); setAfter(''); setLoss('');
        }} />
        {defender && <div className="build-summary">
          <div className="reverse-defender-tools">
            <MegaToggle value={defender.species} onChange={form => { clear(); setDefenseForm(form); }} />
            <button type="button" className="secondary reverse-stats-toggle" aria-controls="reverse-defender-stats"
              aria-expanded={showDefenseStats} onClick={() => setShowDefenseStats(open => !open)}>実数値</button>
          </div>
          <div id="reverse-defender-stats" data-expanded={showDefenseStats}>
            <div className="summary-badges"><span>{jp(defender.nature)}</span><span>{jp(defender.ability)}</span>
              {defender.item && <span>{jp(defender.item)}</span>}</div>
            <StatStrip build={defender} />
          </div>
        </div>}
      </Panel>
      <Panel title="相手の攻撃" step="↗" className="attack-panel">
        <div className="form-grid">
          <div className="filter-select">
            <SpeciesSelect label="相手のポケモン・フォルム" value={opponent} onChange={name => changeOpponent(name, false)} />
            <MegaToggle value={opponent} onChange={name => changeOpponent(name, true)} />
          </div>
          <MoveSelect label="使った技" value={move} choices={learnedMoves} onChange={name => { clear(); setMove(name); }} />
          <AbilitySelect name={opponent} ability={ability} unknown onChange={a => { clear(); setAbility(a); }} />
          {stone ? <label className="field"><span>相手の持ち物</span><input readOnly value={jp(stone)} /></label>
            : <Select label="相手の持ち物" value={item} onChange={i => { clear(); setItem(i); }}>
              <option value="?">不明（倍率比較）</option><option value="">持ち物なし</option>
              {item && item !== '?' && !itemChoices.includes(item) && <option value={item}>{jp(item)}（選択中）</option>}
              {itemChoices.map(i => <option key={i} value={i}>
                {i === 'Leftovers' ? '持ち物あり（火力補正なし）' : candidateItemLabel(i, move)}
              </option>)}
            </Select>}
        </div>
        <BattleConditions value={conditions} onChange={c => { clear(); setConditions(c); }} reverse
          attackerAbilities={ability ? [ability] : abilitiesFor(opponent)} defenderAbility={defender?.ability} />
      </Panel>
      <Panel title="観測したダメージ" step="−">
        <div className="segmented" aria-label="ダメージの入力方法">
          <button type="button" aria-pressed={mode === 'hp'} onClick={() => { clear(); setMode('hp'); }}>HPの前後</button>
          <button type="button" aria-pressed={mode === 'loss'} onClick={() => { clear(); setMode('loss'); }}>減少量</button>
        </div>
        <div className="form-grid">
          <NumberField label="攻撃前HP" value={before} min={1} max={max} placeholder={max ? `満タン（${max}）` : undefined}
            onChange={v => { clear(); setBefore(v); }} />
          {mode === 'hp' ? <NumberField label="攻撃後HP" value={after} min={0} max={max} placeholder="例 96"
            onChange={v => { clear(); setAfter(v); }} /> : <NumberField label="減少したHP" value={loss} min={0} max={max} placeholder="例 72"
            onChange={v => { clear(); setLoss(v); }} />}
        </div>
        <button className="primary action" type="submit" disabled={busy}>{busy ? '候補を計算中…' : '候補を絞り込む'} <span aria-hidden="true">→</span></button>
      </Panel>
    </form>
    <Panel title="絞り込み結果" step="⌕" id="reverse-result">
      <div aria-live="polite">
        {error ? <p className="alert" role="alert">{error}</p> : busy ? <p className="empty-result">ダメージ乱数を照合しています…</p>
          : !result ? <EmptyResult /> : <>
            <p className="candidate-count">持ち物候補 <strong>{candidates.length}</strong> 件</p>
            {result.excluded.length > 0 && <p className="note">対象外の特性: {result.excluded.map(jp).join('、')}</p>}
            {!candidates.length ?
              <p className="note">一致する候補がありません。技、HP、特性や天候などの対戦条件を確認してください。</p>
              : <div className="candidates">{candidates.map(item => <Candidate key={item.name} item={item} stat={statNames[result.stat]} move={move} />)}</div>}
            {move !== 'Acrobatics' && candidates.some(item => !item.name) && <p className="note">「持ち物なし（×1）」には、この技のダメージを強化しない持ち物も含みます。</p>}
          </>}
      </div>
    </Panel>
  </div>;
}

function CombatantFields({ label, records, record, build, preview, nature, rank, children, onSelect, onChange, onMegaChange,
  onMegaAbilityChange, onNatureChange, onRankChange }: {
  label: string; records: BuildRecord[]; record?: BuildRecord; build: Build; preview: Build;
  nature?: NatureAdjustment; rank?: number; children?: ReactNode;
  onSelect: (record?: BuildRecord) => void; onChange: (build: Build) => void;
  onMegaChange: (form: string) => void; onMegaAbilityChange: (ability: string) => void;
  onNatureChange: (stat: DamageStat, sign: NatureSign) => void;
  onRankChange: (stat: DamageStat, rank: number) => void;
}) {
  return <div className="combatant-fields">
    {records.length > 0 && <Select label={label} value={record?.id ?? ''}
      onChange={id => onSelect(records.find(candidate => candidate.id === id))}>
      <option value="">ポケモンを直接選ぶ</option>
      <optgroup label="登録済み個体">
        {records.map(candidate => <option key={candidate.id} value={candidate.id}>{recordName(candidate)}</option>)}
      </optgroup>
    </Select>}
    {!record && <BuildSpeciesSelect build={build} onChange={onChange} preferWeather />}
    <MegaToggle value={preview.species} onChange={onMegaChange} />
    {children}
    {nature && <div className="damage-modifiers">
      <DamageNature value={nature} onChange={record ? undefined : sign => onNatureChange(nature.stat, sign)} />
      <RankSelect stat={nature.stat} value={rank} onChange={next => onRankChange(nature.stat, next)} />
    </div>}
    {record ? <>
      <p className="note">特性　{jp(preview.ability)}{preview.item && ` · ${jp(preview.item)}`}</p>
      <StatStrip build={preview} />
      <details className="conditions build-settings" key={record.id}>
        <summary>能力ポイントを一時変更{build.points !== record.points && <span>一時変更中</span>}</summary>
        <p className="note">変更はこの計算に適用されます。</p>
        <BuildPoints build={build} onChange={onChange} showStats={false} />
        {build.points !== record.points && <button type="button" className="secondary reset-points"
          onClick={() => onChange({ ...build, points: record.points })}>登録した配分に戻す</button>}
      </details>
    </> : <>
      <details className="conditions build-settings">
        <summary>特性・持ち物・能力ポイント</summary>
        <div className="form-grid conditions-body">
          <BuildModifiers build={build} preview={preview} onChange={onChange} onMegaAbilityChange={onMegaAbilityChange} />
        </div>
        <BuildPoints build={build} preview={preview} nature={nature} onChange={onChange} />
      </details>
    </>}
  </div>;
}

type MegaChoice = { form: string; ability?: string };
type NatureSigns = Partial<Record<DamageStat, NatureSign>>;
type TemporaryPoints = Pick<BuildRecord, 'id' | 'points'>;

function changedPoints(record: BuildRecord, points: Build['points']): TemporaryPoints | undefined {
  return stats.some(stat => points[stat] !== record.points[stat]) ? { id: record.id, points } : undefined;
}

function chosenBuild(build: Build, mega: MegaChoice | undefined) {
  const active = battleForm(build, mega?.form);
  return mega?.ability && active.species === mega.form && abilitiesFor(active.species).includes(mega.ability)
    ? { ...active, ability: mega.ability } : active;
}

function Forward({ records }: { records: BuildRecord[] }) {
  const [attackId, setAttackId] = useState<string>();
  const [defenseId, setDefenseId] = useState<string>();
  const [attackDraft, setAttackDraft] = useState(newBuild);
  const [defenseDraft, setDefenseDraft] = useState(() => newBuild('Tyranitar'));
  const [attackPoints, setAttackPoints] = useState<TemporaryPoints>();
  const [defensePoints, setDefensePoints] = useState<TemporaryPoints>();
  const [attackMega, setAttackMega] = useState<MegaChoice>();
  const [defenseMega, setDefenseMega] = useState<MegaChoice>();
  const [attackSigns, setAttackSigns] = useState<NatureSigns>({});
  const [defenseSigns, setDefenseSigns] = useState<NatureSigns>({});
  const [move, setMove] = useState('Earthquake');
  const [conditions, setConditions] = useState(defaultConditions);
  const attackRecord = attackId === undefined ? records[0] : records.find(r => r.id === attackId);
  const defenseRecord = defenseId === undefined ? records[1] ?? records[0] : records.find(r => r.id === defenseId);
  const attackBuild = attackRecord && attackPoints?.id === attackRecord.id
    ? { ...attackRecord, points: attackPoints.points } : attackRecord ?? attackDraft;
  const defenseBuild = defenseRecord && defensePoints?.id === defenseRecord.id
    ? { ...defenseRecord, points: defensePoints.points } : defenseRecord ?? defenseDraft;
  const attacker = chosenBuild(attackBuild, attackMega);
  const defender = chosenBuild(defenseBuild, defenseMega);
  const learnedMoves = learnedAttacks(attacker.species);
  const selectedMove = learnedMoves.includes(move) ? move : '';
  const damageStats = damageStatsFor(selectedMove);
  const attackNature = damageStats && {
    stat: damageStats.attacker,
    sign: attackRecord ? natureSign(attackRecord.nature, damageStats.attacker) : attackSigns[damageStats.attacker] ?? '0',
  };
  const defenseNature = damageStats && {
    stat: damageStats.defender,
    sign: defenseRecord ? natureSign(defenseRecord.nature, damageStats.defender) : defenseSigns[damageStats.defender] ?? '0',
  };
  function updateAttackMove(species: string) {
    if (move && !learnedAttacks(species).includes(move)) setMove('');
  }
  function updateRank(side: 'attacker' | 'defender', stat: DamageStat, rank: number) {
    setConditions(prev => ({ ...prev, [side]: { ...prev[side], boosts: { ...prev[side].boosts, [stat]: rank } } }));
  }
  let result: ReturnType<typeof damageRolls> | undefined;
  let error = '';
  if (selectedMove) {
    try {
      result = damageRolls(attacker, defender, selectedMove, conditions, {
        attacker: attackRecord ? undefined : attackNature,
        defender: defenseRecord ? undefined : defenseNature,
      });
    } catch (err) { error = message(err); }
  }
  return <div className="workbench forward-workbench">
    <div className="stack">
      <Panel title="攻撃側" step="↗" className="attack-panel">
        <CombatantFields label="攻撃するポケモン" records={records} record={attackRecord} build={attackBuild} preview={attacker}
          nature={attackNature} onNatureChange={(stat, sign) => setAttackSigns(old => ({ ...old, [stat]: sign }))}
          rank={attackNature && conditions.attacker.boosts[attackNature.stat]} onRankChange={(stat, rank) => updateRank('attacker', stat, rank)}
          onSelect={record => {
            setAttackId(record?.id ?? ''); setAttackMega(undefined); setAttackPoints(undefined);
            updateAttackMove((record ?? attackDraft).species);
          }} onChange={next => {
            if (attackRecord) {
              setAttackPoints(changedPoints(attackRecord, next.points));
              return;
            }
            const speciesChanged = next.species !== attackBuild.species;
            setAttackId(''); setAttackDraft(next);
            if (speciesChanged) {
              setAttackMega(undefined);
              updateAttackMove(next.species);
            }
          }} onMegaChange={form => {
            setAttackMega({ form });
            updateAttackMove(form);
          }} onMegaAbilityChange={ability => setAttackMega({ form: attacker.species, ability })}>
          <MoveSelect label="攻撃技" value={selectedMove} choices={learnedMoves} onChange={setMove} />
        </CombatantFields>
      </Panel>
      <Panel title="防御側" step="↓" className="defense-panel">
        <CombatantFields label="受けるポケモン" records={records} record={defenseRecord} build={defenseBuild} preview={defender}
          nature={defenseNature} onNatureChange={(stat, sign) => setDefenseSigns(old => ({ ...old, [stat]: sign }))}
          rank={defenseNature && conditions.defender.boosts[defenseNature.stat]} onRankChange={(stat, rank) => updateRank('defender', stat, rank)}
          onSelect={record => {
            setDefenseId(record?.id ?? ''); setDefenseMega(undefined); setDefensePoints(undefined);
          }} onChange={next => {
            if (defenseRecord) {
              setDefensePoints(changedPoints(defenseRecord, next.points));
              return;
            }
            const speciesChanged = next.species !== defenseBuild.species;
            setDefenseId(''); setDefenseDraft(next);
            if (speciesChanged) setDefenseMega(undefined);
          }} onMegaChange={form => setDefenseMega({ form })}
          onMegaAbilityChange={ability => setDefenseMega({ form: defender.species, ability })} />
      </Panel>
      <Panel title="対戦条件">
        <BattleConditions value={conditions} onChange={setConditions} reverse={false}
          attackerAbilities={[attacker.ability]} defenderAbility={defender.ability} />
      </Panel>
    </div>
    <Panel title="ダメージ範囲" step="↗" className="forward-result">
      <div aria-live="polite">
        {error ? <p className="alert" role="alert">{error}</p> : result && selectedMove
          ? <DamageGraphic result={result} attacker={attacker.species} defender={defender.species} move={selectedMove} />
          : <EmptyResult forward />}
      </div>
    </Panel>
  </div>;
}

function hpRange(min: number, max: number) {
  return min === max ? String(min) : `${min}〜${max}`;
}

function DamageGraphic({ result, attacker, defender, move }: {
  result: ReturnType<typeof damageRolls>; attacker: string; defender: string; move: string;
}) {
  const min = Math.min(...result.rolls);
  const max = Math.max(...result.rolls);
  const { currentHP, maxHP } = result;
  const minPercent = min / maxHP * 100;
  const maxPercent = max / maxHP * 100;
  const percent = min === max ? minPercent.toFixed(1) : `${minPercent.toFixed(1)}〜${maxPercent.toFixed(1)}`;
  const minRemaining = currentHP - Math.max(...result.losses);
  const maxRemaining = currentHP - Math.min(...result.losses);
  const minRemainingPercent = minRemaining / maxHP * 100;
  const maxRemainingPercent = maxRemaining / maxHP * 100;
  const hpLevel = minRemainingPercent <= 20 ? 'low' : minRemainingPercent <= 50 ? 'medium' : 'high';
  return <>
    <div className="damage-graphic">
      <div className="damage-matchup">
        <div className="combatant">
          <small>攻撃側</small><strong>{jp(attacker)}</strong>
          <dl><div><dt>威力</dt><dd>{result.movePower}</dd></div>
            <div><dt>{statNames[result.offense.stat]}</dt><dd>{result.offense.value}</dd></div></dl>
        </div>
        <div className="combatant">
          <small>防御側</small><strong>{jp(defender)}</strong>
          <dl><div><dt>HP</dt><dd>{currentHP === maxHP ? maxHP : `${currentHP} / ${maxHP}`}</dd></div>
            <div><dt>{statNames[result.defense.stat]}</dt><dd>{result.defense.value}</dd></div></dl>
        </div>
      </div>
      <div className="damage-measure">
        <span className="damage-move">{jp(move)}</span>
        <div className="damage-values"><strong>{hpRange(min, max)} <small>ダメージ</small></strong><span>{percent}%</span></div>
        <div className="hp-caption"><span>残りHP</span><strong>{hpRange(minRemaining, maxRemaining)} / {maxHP}</strong></div>
        <div className="damage-meter" data-hp={hpLevel} aria-hidden="true"
          style={{
            '--hp-before': `${currentHP / maxHP * 100}%`,
            '--hp-min': `${minRemainingPercent}%`,
            '--hp-max': `${maxRemainingPercent}%`,
          } as CSSProperties}>
          <div className="hp-possible" />
          <div className="hp-guaranteed" />
          <span className="damage-tick" aria-hidden="true" />
        </div>
        <div className="damage-scale" aria-hidden="true"><span>0%</span><span>50%</span><span>100%</span></div>
      </div>
    </div>
    <details className="roll-details" onToggle={event => {
      const detail = event.currentTarget;
      if (detail.open && detail.getClientRects().length && matchMedia(mobileLayout).matches) {
        detail.closest('.forward-result')?.scrollIntoView({ block: 'start' });
      }
    }}>
      <summary>実数値・乱数の内訳</summary>
      <div className="chart">{result.rolls.map((roll, i) => <div key={i}>
        <span>{roll}</span><i style={{ height: `${Math.max(3, roll / Math.max(1, max) * 75)}px` }} />
      </div>)}</div>
    </details>
  </>;
}

function Roster({ records, update, signedIn }: {
  records: BuildRecord[]; update: (next: SetStateAction<BuildRecord[]>) => void; signedIn: boolean;
}) {
  const [draft, setDraft] = useState<Build>(newBuild);
  const [form, setForm] = useState<string>();
  const preview = battleForm(draft, form);
  const [original, setOriginal] = useState<BuildRecord>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [mobileView, setMobileView] = useState<'list' | 'editor' | 'paused'>('list');
  const [query, setQuery] = useState('');
  const search = normalizeSearch(query.trim());
  const visibleRecords = records.filter(record => normalizeSearch(`${recordName(record)} ${record.species}`).includes(search));
  function showRoster(view: typeof mobileView) {
    setMobileView(view);
    if (matchMedia(mobileLayout).matches) window.scrollTo(0, 0);
  }
  function edit(record?: BuildRecord, copy = false) {
    setOriginal(copy ? undefined : record);
    const base = record && battleForm(record, baseForm(record.species));
    setDraft(base ? {
      label: base.label, species: base.species, nature: base.nature, ability: base.ability,
      item: base.item, points: { ...base.points },
    } : newBuild());
    setForm(record?.species);
    setConfirmDelete(false);
    setError('');
    setNotice('');
    showRoster('editor');
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    const next = preview.item === draft.item ? draft : { ...draft, item: preview.item };
    const invalid = validateBuild(next);
    if (invalid) { setError(invalid); return; }
    setBusy(true);
    try {
      const record = signedIn ? await saveCloud(next, original)
        : { ...next, id: original?.id ?? crypto.randomUUID(), version: (original?.version ?? 0) + 1 };
      const replace = (rows: BuildRecord[]) => rows.some(r => r.id === record.id)
        ? rows.map(r => r.id === record.id ? record : r) : [...rows, record];
      if (!signedIn) saveGuest(replace(records));
      update(replace);
      setOriginal(record);
      setDraft(next);
      setNotice('育成個体を保存しました。');
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!original) return;
    setBusy(true);
    try {
      if (signedIn) await removeCloud(original);
      const discard = (rows: BuildRecord[]) => rows.filter(r => r.id !== original.id);
      if (!signedIn) saveGuest(discard(records));
      update(discard);
      edit();
      setNotice('育成個体を削除しました。');
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  return <div className={`workbench roster${mobileView === 'editor' ? ' roster-editing' : ''}`}>
    <Panel title="登録済み個体" step="▤" className="roster-list">
      <div className="roster-tools">
        <button type="button" className="primary" disabled={busy} onClick={() => edit()}>＋ 新規登録</button>
        {mobileView === 'paused' && <button type="button" className="secondary mobile-roster-action"
          onClick={() => showRoster('editor')}>編集に戻る</button>}
      </div>
      {(records.length > 6 || query) && <label className="field roster-search"><span>個体を検索</span>
        <input type="search" placeholder="ポケモン名・育成メモ" value={query} onChange={event => setQuery(event.target.value)} />
      </label>}
      {visibleRecords.length ? <div className="record-list">{visibleRecords.map(r => <div className="record" key={r.id}>
        <button type="button" disabled={busy} className={r.id === original?.id ? 'selected' : ''} onClick={() => edit(r)}>
          <strong>{recordName(r)}</strong><small>{jp(r.nature)} · {jp(r.ability)}{r.item ? ` · ${jp(r.item)}` : ''}</small>
        </button>
        <button type="button" disabled={busy} className="secondary" onClick={() => edit(r, true)}>複製</button>
      </div>)}</div> : <p className="note">{records.length ? '一致する個体がありません。' : '育成個体がありません。'}</p>}
      {!signedIn && <p className="note">このブラウザの保存データです。ログイン後はアカウントの個体一覧に切り替わります。</p>}
    </Panel>
    <Panel title={original ? '育成個体を編集' : '育成個体を登録'} step="＋" className="roster-editor">
      <button type="button" className="secondary mobile-roster-action roster-back" onClick={() => showRoster('paused')}>← 個体一覧へ</button>
      <form onSubmit={save}>
        <fieldset disabled={busy} className="editor-fields">
          <BuildFields build={draft} preview={preview} onChange={next => {
            if (next.species !== draft.species) setForm(undefined);
            setDraft(next); setError(''); setNotice('');
          }} onMegaChange={next => { setForm(next); setError(''); setNotice(''); }} />
        </fieldset>
        {error && <p className="alert" role="alert">{error}</p>}
        {notice && <p className="note" role="status">{notice}</p>}
        <div className="editor-actions">
          <button type="submit" className="primary" disabled={busy}>{busy ? '処理中…' : '保存する'}</button>
          {original && <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmDelete(true)}>削除</button>}
        </div>
        {confirmDelete && <div className="delete-confirm">
          <p>この育成個体を削除しますか？</p>
          <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmDelete(false)}>キャンセル</button>
          <button type="button" className="danger" disabled={busy} onClick={remove}>削除する</button>
        </div>}
      </form>
    </Panel>
  </div>;
}

createRoot(document.getElementById('root')!).render(<App />);
