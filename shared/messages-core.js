import {
    DEN_WORDS,
    DEN_WORDS_SLUSNE,
    HEADER_TEXTS,
    HEADER_TEXTS_SLUSNE,
    MOZEM_ITEM_TEXTS,
    MOZEM_ITEM_TEXTS_SLUSNE,
    MOZEM_SKY_TEXTS,
    MOZEM_SKY_TEXTS_SLUSNE,
    MOZEM_UNKNOWN,
    MOZEM_UNKNOWN_SLUSNE,
    MOZEM_WORDS,
    MOZEM_WORDS_SLUSNE,
} from './messages-mozem.js';
import { TERAZ_TEXTS, TERAZ_TEXTS_SLUSNE } from './messages-teraz.js';
import {
    NIGHT_MESSAGES,
    NIGHT_MESSAGES_SLUSNE,
    PRICE_MESSAGES,
    PRICE_MESSAGES_SLUSNE,
    SLOT_MESSAGES,
    SLOT_MESSAGES_SLUSNE,
    polite,
} from './messages-zaklad.js';

export * from './messages-zaklad.js';
export * from './messages-mozem.js';
export * from './messages-oznamenia.js';
export * from './messages-teraz.js';

const DRZY = {
    SLOT_MESSAGES,
    NIGHT_MESSAGES,
    PRICE_MESSAGES,
    MOZEM_WORDS,
    DEN_WORDS,
    MOZEM_ITEM_TEXTS,
    MOZEM_UNKNOWN,
    MOZEM_SKY_TEXTS,
    HEADER_TEXTS,
    TERAZ_TEXTS,
};

const SLUSNY = {
    SLOT_MESSAGES: SLOT_MESSAGES_SLUSNE,
    NIGHT_MESSAGES: NIGHT_MESSAGES_SLUSNE,
    PRICE_MESSAGES: PRICE_MESSAGES_SLUSNE,
    MOZEM_WORDS: MOZEM_WORDS_SLUSNE,
    DEN_WORDS: DEN_WORDS_SLUSNE,
    MOZEM_ITEM_TEXTS: MOZEM_ITEM_TEXTS_SLUSNE,
    MOZEM_UNKNOWN: MOZEM_UNKNOWN_SLUSNE,
    MOZEM_SKY_TEXTS: MOZEM_SKY_TEXTS_SLUSNE,
    HEADER_TEXTS: HEADER_TEXTS_SLUSNE,
    TERAZ_TEXTS: TERAZ_TEXTS_SLUSNE,
};

export function voiceTexts(voice = 'drzy') {
    return polite(voice) ? SLUSNY : DRZY;
}
