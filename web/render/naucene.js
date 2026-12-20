import { naucenaPredpoved } from '../../shared/ucenie.js';

let pamat = {
    forecast:  (undefined),
    ucenie:  (undefined),
    naucena:  (null),
};

export function sNaucenim(state) {
    if (pamat.forecast !== state.forecast || pamat.ucenie !== state.ucenie) {
        pamat = { forecast: state.forecast, ucenie: state.ucenie, naucena: naucenaPredpoved(state.forecast, state.ucenie) };
    }
    return pamat.naucena === state.forecast ? state : { ...state, forecast: pamat.naucena };
}
