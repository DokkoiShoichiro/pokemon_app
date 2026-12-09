import { createClient } from '@supabase/supabase-js';
import { newBuild, type Build, type BuildRecord } from './battle.ts';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase = url && key ? createClient(url, key) : null;
const guestKey = 'champions.lab.builds.v1';

export function guestRecords(): BuildRecord[] {
  const stored = localStorage.getItem(guestKey);
  if (stored) return JSON.parse(stored) as BuildRecord[];
  return [{
    ...newBuild(), id: 'sample-garchomp', version: 1, label: '物理アタッカー',
    ability: 'Rough Skin', nature: 'Jolly', points: { hp: 2, atk: 32, def: 0, spa: 0, spd: 0, spe: 32 },
  }, {
    ...newBuild('Rotom-Wash'), id: 'sample-rotom', version: 1, label: '耐久振り',
    nature: 'Bold', item: 'Sitrus Berry', points: { hp: 32, atk: 0, def: 32, spa: 0, spd: 2, spe: 0 },
  }];
}

export function saveGuest(records: BuildRecord[]) {
  localStorage.setItem(guestKey, JSON.stringify(records));
}

type Row = { id: string; version: number; build: Build };
const fromRow = (row: Row): BuildRecord => ({ ...row.build, id: row.id, version: row.version });

export async function loadCloud(): Promise<BuildRecord[]> {
  const { data, error } = await supabase!.from('builds').select('id,version,build').order('created_at');
  if (error) throw error;
  return data.map(fromRow);
}

export async function saveCloud(build: Build, original?: BuildRecord) {
  const table = supabase!.from('builds');
  const version = (original?.version ?? 0) + 1;
  const write = original
    ? table.update({ version, build }).eq('id', original.id).eq('version', original.version)
    : table.insert({ version, build });
  const { data, error } = await write.select('id,version,build').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('別の端末で更新されています。最新データを読み込み、編集内容を確認してから保存してください。');
  return fromRow(data);
}

export async function removeCloud(original: BuildRecord) {
  const { data, error } = await supabase!.from('builds').delete()
    .eq('id', original.id).eq('version', original.version).select('id').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('別の端末で更新または削除されています。最新データを読み込んでください。');
}
