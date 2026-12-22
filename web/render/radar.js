import { DNES_TEXTS } from '../../shared/messages-core.js';
import { RADAR } from '../../shared/config.js';
import { legendaPrechod, RADAR_ZASEK } from '../../shared/radar.js';
import { show } from './write.js';

const HLASKY = {
    chyba: 'Radar sa nepodarilo načítať.',
    ticho: `Radar OPERA neposiela snímky už viac ako ${RADAR.minulostMin / 60} hodiny. Skús to neskôr.`,
    mimo: 'Pre toto miesto radar nemáme. Pokrýva len Európu.',
    bezpolohy: 'Radar ukáže tvoje okolie, keď v Nastavení zadáš polohu.',
};

function farbyLegendy(el) {
    for (const b of el.querySelectorAll('b')) {
        const legenda = legendaPrechod( (Number(b.dataset.typ)));
        if (b.style.background !== legenda) b.style.background = legenda;
    }
}

function hlaskyRadaru(state, dom) {
    show(dom.rdBezModelu, state.radarStav === 'ok' && state.radarHotovo && state.radarBezModelu);
    const hlaska = HLASKY[state.radarStav] ?? '';
    show(dom.rdHlaska, !!hlaska);
    dom.rdHlaskaText.textContent = hlaska;
    show(dom.rdZnova, state.radarStav === 'chyba' || state.radarStav === 'ticho');
    const bublina = state.radarZasek ? RADAR_ZASEK.text : state.radarMeska;
    show(dom.rdBublina, !!bublina && state.radarStav === 'ok');
    dom.rdBublinaText.textContent = bublina ?? '';
    dom.rdBublinaOk.textContent = state.radarZasek ? RADAR_ZASEK.znova : 'OK';
}

export function renderRadar(state, dom) {
    if (state.panel !== 'radar') return;
    dom.rdOblaky.setAttribute('aria-pressed', String(state.radarOblaky));
    dom.rdHraj.setAttribute('aria-label', state.radarHra ? 'Zastaviť' : 'Pustiť');
    show(dom.rdIkonaHraj, !state.radarHra);
    show(dom.rdIkonaStoj, state.radarHra);
    dom.rdRychlost.textContent = `${state.rychlost}×`;
    dom.rdRychlost.setAttribute('aria-label', DNES_TEXTS.rychlost(state.rychlost));
    for (const b of dom.rdRozsahy.querySelectorAll('button'))
        b.setAttribute('aria-pressed', String(b.dataset.rozsah === state.radarRozsah));
    farbyLegendy(dom.rdIntenzita);
    show(dom.rdObnova, state.radarObnovuje);
    const caka = state.radarStav === 'nacitavam' || (state.radarStav === 'ok' && !state.radarHotovo);
    show(dom.rdSvitanie, caka);
     (dom.rdHraj).disabled = caka;
    dom.rdOs.setAttribute('aria-disabled', String(caka));
    dom.rdDok.classList.toggle('caka', caka);
    for (const b of dom.rdRozsahy.querySelectorAll('button')) b.disabled = caka;
    hlaskyRadaru(state, dom);
    const sRadarom = state.radarStav !== 'mimo' && state.radarStav !== 'bezpolohy';
    show(dom.rdDok, sRadarom);
    show(dom.rdRozsahy, sRadarom);
    show(dom.rdIntenzita, sRadarom);
}
