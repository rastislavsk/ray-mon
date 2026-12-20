import { voiceTexts as coreTexts } from './messages-core.js';
import { sedemTexts } from './messages-sedem.js';
import { statistikaTexts } from './messages-statistika.js';

export * from './messages-core.js';
export * from './messages-sedem.js';
export * from './messages-statistika.js';

const DRZY = { ...coreTexts('drzy'), SEDEM_TEXTS: sedemTexts('drzy'), STATISTIKA_TEXTS: statistikaTexts('drzy') };

const SLUSNY = { ...coreTexts('slusny'), SEDEM_TEXTS: sedemTexts('slusny'), STATISTIKA_TEXTS: statistikaTexts('slusny') };

export function voiceTexts(voice = 'drzy') {
    return voice === 'slusny' ? SLUSNY : DRZY;
}
