import { TERAZ_STLPCE } from './config.js';

export function stlpceDlazdic(veci) {
    const pravyIds = TERAZ_STLPCE.pravy;
    const lavy = veci.filter((v) => !pravyIds.includes(v.id));
    const pravy = pravyIds.flatMap((id) => veci.filter((v) => v.id === id));
    return { lavy, pravy };
}
