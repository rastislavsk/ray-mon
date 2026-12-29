import { pvDnes } from '../../shared/pv-cas.js';
import { localDateKey } from '../../shared/solar.js';
import { naucenaPredpoved } from '../../shared/ucenie.js';

let pamat = {
    forecast:  (undefined),
    ucenie:  (undefined),
    naucena:  (null),
};

let meranie = {
    z:  (null),
    kluc: '',
    pv:  (null),
};

function dnesneMeranie(state) {
    const pv = pvDnes(state.pv, state.now, state.site.timezone);
    if (pv === state.pv) return pv;
    const kluc = `${localDateKey(state.now, state.site.timezone)} ${pv?.dailyEnergyKwh}`;
    if (meranie.z !== state.pv || meranie.kluc !== kluc) meranie = { z: state.pv, kluc, pv };
    return meranie.pv;
}

export function sNaucenim(state) {
    if (pamat.forecast !== state.forecast || pamat.ucenie !== state.ucenie) {
        pamat = { forecast: state.forecast, ucenie: state.ucenie, naucena: naucenaPredpoved(state.forecast, state.ucenie) };
    }
    const pv = dnesneMeranie(state);
    return pamat.naucena === state.forecast && pv === state.pv ? state : { ...state, forecast: pamat.naucena, pv };
}
