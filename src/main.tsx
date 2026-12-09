import { useEffect, useRef, useState, type FormEvent, type SetStateAction } from 'react';
import { createRoot } from 'react-dom/client';
import type { Session } from '@supabase/supabase-js';
import {
  actualStats, damageRolls, defaultConditions, items, jp, moves, newBuild, reverseDamage, species, statNames,
  validateBuild, type Build, type BuildRecord, type Match,
} from './battle.ts';
import {
  AbilitySelect, BattleConditions, BuildFields, BuildSelect, NumberField, Panel, Search, Select, StatStrip, recordName,
} from './components.tsx';
import { guestRecords, loadCloud, removeCloud, saveCloud, saveGuest, supabase } from './storage.ts';
import './style.css';

type Tab = 'reverse' | 'forward' | 'roster';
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
  const [records, setRecords] = useState<BuildRecord[]>(() => signedIn ? [] : guestRecords());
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
    forward: ['ダメージ計算', '育成個体と対戦条件を選び、攻撃のダメージ範囲を確認します。'],
    roster: ['育成個体', '配分ごとに個体を保存して、逆算とダメージ計算に呼び出せます。'],
  }[tab];

  return <main className="shell">
    <nav className="navigation" aria-label="機能">{tabs.map(t => <button key={t.id} type="button"
      aria-current={t.id === tab ? 'page' : undefined} onClick={() => setTab(t.id)}>
      <b aria-hidden="true">{t.icon}</b>{t.label}
    </button>)}</nav>
    <div className="page-heading">
      <div><h1>{heading[0]}</h1><p>{heading[1]}</p></div>
      <span className="format"><i /> シングル / Lv.50</span>
    </div>
    {syncError && <p className="alert" role="alert">{syncError}</p>}
    {tab === 'reverse' && <Reverse records={records} />}
    {tab === 'forward' && <Forward records={records} />}
    {tab === 'roster' && <Roster records={records} update={updateRecords} signedIn={signedIn} />}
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
    ranges.push(first === last ? String(first) : `${first}–${last}`);
  }
  return ranges.join('、');
}

function Candidate({ m, stat }: { m: Match; stat: string }) {
  const labels = m.items.map(x => x ? jp(x) : '持ち物なし');
  const range = m.rolls[0] === m.rolls.at(-1) ? m.rolls[0] : `${m.rolls[0]}–${m.rolls.at(-1)}`;
  return <details className="candidate">
    <summary>
      <div><strong>{labels.length > 1 ? `${labels[0]} ほか${labels.length - 1}種` : labels[0]}</strong>
        <span>{jp(m.ability)} · {m.nature}{m.nature === '無補正' ? '' : '補正'} · {stat} {abbreviate(m.points)} pt</span></div>
      <div className="candidate-damage"><strong>{range}</strong><span>ダメージ</span></div>
    </summary>
    <div className="candidate-body">
      <p><strong>性格</strong> {m.natureNames.map(jp).join('、')}</p>
      <p><strong>持ち物</strong> {labels.join('、')}</p>
      <p><strong>一致する乱数</strong> {m.matching} / {m.rolls.length}</p>
    </div>
  </details>;
}

function EmptyResult({ forward = false }: { forward?: boolean }) {
  return <div className="empty-result">
    <div className="empty-art" aria-hidden="true"><span>⌕</span></div>
    <strong>計算結果がここに表示されます</strong>
    <p>{forward ? '攻撃側・防御側と技を選んで計算してください。' : '登録個体と相手の技を選び、実測したHPを入力してください。'}</p>
  </div>;
}

function Reverse({ records }: { records: BuildRecord[] }) {
  const [id, setId] = useState('');
  const defender = records.find(r => r.id === id) ?? records[0];
  const max = defender ? actualStats(defender).hp : undefined;
  const [opponent, setOpponent] = useState('Dragonite');
  const [ability, setAbility] = useState('');
  const [item, setItem] = useState('?');
  const [move, setMove] = useState('Earthquake');
  const [mode, setMode] = useState<'hp' | 'loss'>('hp');
  const [before, setBefore] = useState('');
  const [after, setAfter] = useState('');
  const [loss, setLoss] = useState('');
  const [conditions, setConditions] = useState(defaultConditions);
  const [result, setResult] = useState<ReturnType<typeof reverseDamage>>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(20);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);

  function clear() {
    worker.current?.terminate();
    worker.current = null;
    setBusy(false);
    setResult(undefined);
    setError('');
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    clear();
    if (!defender || max === undefined) { setError('受けた育成個体を登録してください。'); return; }
    if (!(mode === 'hp' ? after : loss)) { setError('攻撃後HPまたは減少量を入力してください。'); return; }
    const start = before ? Number(before) : max;
    const end = mode === 'hp' ? Number(after) : start - Number(loss);
    if (end === 0 && !before) { setError('ひんしの場合は攻撃前HPを入力してください。'); return; }
    setShown(20);
    setBusy(true);
    const calcWorker = new Worker(new URL('./reverse.worker.ts', import.meta.url), { type: 'module' });
    worker.current = calcWorker;
    calcWorker.onmessage = (e: MessageEvent<{ result?: ReturnType<typeof reverseDamage>; error?: string }>) => {
      setResult(e.data.result);
      setError(e.data.error ?? '');
      setBusy(false);
      calcWorker.terminate();
      worker.current = null;
    };
    calcWorker.onerror = () => {
      setError('計算を開始できませんでした。もう一度お試しください。');
      setBusy(false);
      calcWorker.terminate();
      worker.current = null;
    };
    const args: Parameters<typeof reverseDamage> = [opponent, ability, item, defender, move, conditions,
      { before: start, loss: start - end, fainted: end === 0 }];
    calcWorker.postMessage(args);
  }

  return <div className="workbench">
    <form className="stack" onSubmit={submit}>
      <Panel title="受けたポケモン" subtitle="登録した育成個体から選択" step="↓">
        <BuildSelect label="自分の育成個体" records={records} build={defender} onChange={next => {
          clear(); setId(next); setBefore(''); setAfter(''); setLoss('');
        }} />
        {defender && <div className="build-summary">
          <div className="summary-badges"><span>{jp(defender.nature)}</span><span>{jp(defender.ability)}</span>
            {defender.item && <span>{jp(defender.item)}</span>}</div>
          <StatStrip build={defender} />
        </div>}
      </Panel>
      <Panel title="相手の攻撃" step="↗">
        <div className="form-grid">
          <Search label="相手のポケモン・フォルム" value={opponent} choices={species}
            onChange={name => { clear(); setOpponent(name); setAbility(''); }} />
          <Search label="使った技" value={move} choices={moves} onChange={name => { clear(); setMove(name); }} />
          <AbilitySelect name={opponent} ability={ability} unknown onChange={a => { clear(); setAbility(a); }} />
          <Select label="相手の持ち物" value={item} onChange={i => { clear(); setItem(i); }}>
            <option value="?">不明（候補を比較）</option><option value="">持ち物なし</option>
            {items.map(i => <option key={i} value={i}>{jp(i)}</option>)}
          </Select>
        </div>
        <BattleConditions value={conditions} onChange={c => { clear(); setConditions(c); }} reverse />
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
    <Panel title="絞り込み結果" step="⌕">
      <div aria-live="polite">
        {error ? <p className="alert" role="alert">{error}</p> : busy ? <p className="empty-result">ダメージ乱数を照合しています…</p>
          : !result ? <EmptyResult /> : <>
            <div className="result-top"><strong>{result.matches.length}<small> 組</small></strong><span>一致した候補グループ</span></div>
            {(result.excluded.length > 0 || result.skippedItems.length > 0) && <p className="note">対象外の効果: {[...result.excluded, ...result.skippedItems].map(jp).join('、')}</p>}
            {!result.matches.length ?
              <p className="note">一致する候補がありません。技、HP、特性や天候などの対戦条件を確認してください。</p>
              : <div className="candidates">{result.matches.slice(0, shown).map((m, i) => <Candidate key={i} m={m} stat={statNames[result.stat]} />)}</div>}
            {shown < result.matches.length && <button type="button" className="secondary more" onClick={() => setShown(shown + 20)}>さらに表示</button>}
          </>}
      </div>
    </Panel>
  </div>;
}

function Forward({ records }: { records: BuildRecord[] }) {
  const [attackId, setAttackId] = useState('');
  const [defenseId, setDefenseId] = useState('');
  const [move, setMove] = useState('Earthquake');
  const [conditions, setConditions] = useState(defaultConditions);
  const [result, setResult] = useState<ReturnType<typeof damageRolls>>();
  const [error, setError] = useState('');
  const attacker = records.find(r => r.id === attackId) ?? records[0];
  const defender = records.find(r => r.id === defenseId) ?? records[1] ?? records[0];
  function reset() { setResult(undefined); setError(''); }
  function submit(event: FormEvent) {
    event.preventDefault();
    reset();
    try {
      if (!attacker || !defender) throw new Error('攻撃側と防御側の育成個体を登録してください。');
      setResult(damageRolls(attacker, defender, move, conditions));
    } catch (err) { setError(message(err)); }
  }
  return <div className="workbench">
    <form className="stack" onSubmit={submit}>
      <Panel title="攻撃側" step="↗">
        <div className="form-grid">
          <BuildSelect label="攻撃する育成個体" records={records} build={attacker} onChange={id => {
            reset(); setAttackId(id); setConditions(c => ({ ...c, attacker: { ...c.attacker, hp: undefined } }));
          }} />
          <Search label="攻撃技" value={move} choices={moves} onChange={name => { reset(); setMove(name); }} />
        </div>
        {attacker && <p className="note">特性　{jp(attacker.ability)}</p>}
      </Panel>
      <Panel title="防御側" step="↓">
        <BuildSelect label="受ける育成個体" records={records} build={defender} onChange={id => {
          reset(); setDefenseId(id); setConditions(c => ({ ...c, defender: { ...c.defender, hp: undefined } }));
        }} />
        {defender && <p className="note">特性　{jp(defender.ability)}</p>}
        <BattleConditions value={conditions} onChange={c => { reset(); setConditions(c); }} reverse={false}
          attackerMax={attacker && actualStats(attacker).hp} defenderMax={defender && actualStats(defender).hp} />
        <button className="primary action" type="submit">ダメージを計算 <span aria-hidden="true">→</span></button>
      </Panel>
    </form>
    <Panel title="ダメージ範囲" step="↗">
      <div aria-live="polite">
        {error ? <p className="alert" role="alert">{error}</p> : !result ? <EmptyResult forward /> : <>
          <div className="result-top"><strong>{Math.min(...result.rolls)}–{Math.max(...result.rolls)}<small> HP</small></strong>
            <span>最大HPの {(Math.min(...result.rolls) / result.maxHP * 100).toFixed(1)}%–{(Math.max(...result.rolls) / result.maxHP * 100).toFixed(1)}%</span></div>
          <div className="chart" aria-label="ダメージ乱数の内訳">{result.rolls.map((roll, i) => <div key={i}>
            <span>{roll}</span><i style={{ height: `${Math.max(3, roll / Math.max(1, ...result.rolls) * 75)}px` }} />
          </div>)}</div>
        </>}
      </div>
    </Panel>
  </div>;
}

function Roster({ records, update, signedIn }: {
  records: BuildRecord[]; update: (next: SetStateAction<BuildRecord[]>) => void; signedIn: boolean;
}) {
  const [draft, setDraft] = useState<Build>(newBuild);
  const [original, setOriginal] = useState<BuildRecord>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  function edit(record?: BuildRecord, copy = false) {
    setOriginal(copy ? undefined : record);
    setDraft(record ? {
      label: record.label, species: record.species, nature: record.nature, ability: record.ability,
      item: record.item, points: { ...record.points },
    } : newBuild());
    setConfirmDelete(false);
    setError('');
    setNotice('');
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    const invalid = validateBuild(draft);
    if (invalid) { setError(invalid); return; }
    setBusy(true);
    try {
      const record = signedIn ? await saveCloud(draft, original)
        : { ...draft, id: original?.id ?? crypto.randomUUID(), version: (original?.version ?? 0) + 1 };
      const replace = (rows: BuildRecord[]) => rows.some(r => r.id === record.id)
        ? rows.map(r => r.id === record.id ? record : r) : [...rows, record];
      if (!signedIn) saveGuest(replace(records));
      update(replace);
      setOriginal(record);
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
  return <div className="workbench roster">
    <Panel title="登録済み個体" step="▤">
      <button type="button" className="secondary" disabled={busy} onClick={() => edit()}>＋ 新規登録</button>
      {records.length ? <div className="record-list">{records.map(r => <div className="record" key={r.id}>
        <button type="button" disabled={busy} className={r.id === original?.id ? 'selected' : ''} onClick={() => edit(r)}>
          <strong>{recordName(r)}</strong><small>{jp(r.nature)} · {jp(r.ability)}{r.item ? ` · ${jp(r.item)}` : ''}</small>
        </button>
        <button type="button" disabled={busy} className="secondary" onClick={() => edit(r, true)}>複製</button>
      </div>)}</div> : <p className="note">育成個体がありません。</p>}
      {!signedIn && <p className="note">このブラウザの保存データです。ログイン後はアカウントの個体一覧に切り替わります。</p>}
    </Panel>
    <Panel title={original ? '育成個体を編集' : '育成個体を登録'} step="＋">
      <form onSubmit={save}>
        <fieldset disabled={busy} className="editor-fields">
          <BuildFields build={draft} onChange={next => { setDraft(next); setError(''); setNotice(''); }} />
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
