// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trainingDates } from '../src/vault/treino.ts';

const log = `# Treinos 2026-11

%% Uma entrada por treino, a mais recente no topo:
### AAAA-MM-DD · Rotina
%%

### 2026-11-30 · Rotina A
Energia: 4/5

### 2026-11-28 · Rotina B
Bom treino.
#### 2026-11-27 não é uma entrada
`;

test('reads workout dates from the training log headings', () => {
  assert.deepEqual([...trainingDates(log)].sort(), ['2026-11-28', '2026-11-30']);
});
