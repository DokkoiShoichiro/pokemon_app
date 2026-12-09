import { reverseDamage } from './battle.ts';

self.onmessage = (event: MessageEvent<Parameters<typeof reverseDamage>>) => {
  try {
    self.postMessage({ result: reverseDamage(...event.data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : '計算に失敗しました。' });
  }
};
