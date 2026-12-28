// SPDX-License-Identifier: GPL-3.0-or-later
// A line or two on each of the eight celebrations of the wheel of the year, for those whose note doesn't say it yet.

import type { Config } from './config.ts';

const SABBATS: { is: RegExp; en: string; pt: string }[] = [
  { is: /samhain/, en: 'The end of the harvest and the start of the dark half of the year. Those who died are remembered.',
    pt: 'O fim das colheitas e o início da metade escura do ano. Lembram-se os que morreram.' },
  { is: /yule|winter solstice|solsticio de inverno/, en: 'The winter solstice: the longest night of the year, and the return of the sun.',
    pt: 'O solstício de inverno: a noite mais longa do ano e o regresso do sol.' },
  { is: /imbolc|candlemas/, en: 'The first signs of spring: the light coming back, and the year’s first lambs and milk. It is linked to Brigid.',
    pt: 'Os primeiros sinais da primavera: a luz que volta, e os primeiros cordeiros e o primeiro leite do ano. Está ligado a Brígida.' },
  { is: /ostara|spring equinox|vernal equinox|equinocio da primavera/, en: 'The spring equinox: day and night are the same length, and what was sown starts to grow.',
    pt: 'O equinócio da primavera: o dia e a noite têm a mesma duração, e o que se semeou começa a crescer.' },
  { is: /beltane/, en: 'The start of summer, with fires and flowers: the land is fertile and full of life.',
    pt: 'O início do verão, com fogueiras e flores: a terra está fértil e cheia de vida.' },
  { is: /litha|midsummer|summer solstice|solsticio de verao/, en: 'The summer solstice: the longest day of the year, with the sun at its height.',
    pt: 'O solstício de verão: o dia mais longo do ano, com o sol no seu auge.' },
  { is: /lughnasa|lammas/, en: 'The first harvest, of the grain: thanks are given with the first bread. It is named after Lugh.',
    pt: 'A primeira colheita, a dos cereais: agradece-se com o primeiro pão. O nome Lughnasadh vem de Lugh.' },
  { is: /mabon|autumn equinox|fall equinox|equinocio d[eo] outono/, en: 'The autumn equinox: day and night are the same length again, and thanks are given for the second harvest.',
    pt: 'O equinócio do outono: o dia e a noite voltam a ter a mesma duração, e agradece-se a segunda colheita.' },
];

/** What is celebrated, by the celebration's name; nothing for one that isn't among the eight. */
export function sabbatAbout(name: string, language: Config['language']): string {
  const plain = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return SABBATS.find((s) => s.is.test(plain))?.[language === 'pt' ? 'pt' : 'en'] ?? '';
}
