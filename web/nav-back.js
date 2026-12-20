import { navPrevFrom, navStep, navStepFrom, sameNavStep } from './state.js';

export function stepBack(store, patch) {
    const state = store.get();
    const here = navStepFrom(history.state);
    const prev = navPrevFrom(history.state);
    if (here && prev && sameNavStep(here, navStep(state)) && sameNavStep(prev, navStep({ ...state, ...patch }))) history.back();
    else store.setState(patch);
}

export function closeDetail(store) {
    const zTyzdna = store.get().weekDetail === 'day' && navPrevFrom(history.state)?.detail === 'week';
    stepBack(store, { weekDetail: zTyzdna ? 'week' : null });
}
