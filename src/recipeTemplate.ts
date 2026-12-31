// SPDX-License-Identifier: GPL-3.0-or-later
import type { Config } from './config.ts';
import { recipeDaysBlock } from './cooking.ts';
import { texts } from './i18n.ts';

/** NotesBook's own recipe note, for a section with no template. With the daily notes' folder, it ends with the days it was cooked. */
export function recipeTemplate(language: Config['language'], dailyFolder = ''): string {
  const pt = language === 'pt';
  const keys = pt ? { status: 'estado', dish: 'prato', time: 'tempo', serves: 'doses', rating: 'avaliacao', source: 'fonte' } : { status: 'status', dish: 'dish', time: 'time', serves: 'serves', rating: 'rating', source: 'source' };
  const words = pt ? ['por experimentar', 'feita', 'favorita', 'Ingredientes', 'Passos', 'Notas', 'O que mudar da próxima vez, trocas, com que vai bem.']
    : ['to try', 'made', 'favourite', 'Ingredients', 'Steps', 'Notes', 'What to change next time, swaps, what it goes well with.'];
  const dishes = pt ? 'entrada, principal, acompanhamento, sopa, sobremesa, pão e bolos, bebida' : 'starter, main, side, soup, dessert, bread and cakes, drink';
  return `---\n${keys.status}: ${words[0]}\n${keys.dish}: \n${keys.time}: \n${keys.serves}: \n${keys.rating}: \n${keys.source}: \n---\n# {{title}}\n\n`
    + `%% ${keys.status}: ${words.slice(0, 3).join(', ')} · ${keys.dish}: ${dishes} %%\n\n## ${words[3]}\n- [ ] \n\n## ${words[4]}\n1. \n\n## ${words[5]}\n%% ${words[6]} %%\n`
    + (dailyFolder.trim() ? `${recipeDaysBlock(dailyFolder, texts(language)).join('\n')}\n` : '');
}
