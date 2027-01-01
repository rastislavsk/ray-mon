import { ODHLASENIE_START } from '../shared/odhlasenie.js';
import { IZBA, LAYOUT_PX, MOZEM_ITEMS, NASTAVENIE_SEKCIE, PANELS } from '../shared/config.js';
import { BUBLINY } from '../shared/dnes-bubliny.js';
import { domaDefault } from '../shared/doma.js';
import { nsOkno } from '../shared/nastavenie-doma.js';
import { klucOkna } from '../shared/nastavenie-zasuvky.js';
import { oznameniaDefault } from '../shared/oznamenia.js';
import { DEFAULT_LOOK, typicalSettings } from '../shared/settings.js';
import { emptySettings, SETUP_STEPS } from '../shared/setup.js';
import { setupInit } from '../shared/setup-flow.js';
import { SERVER_ZACIATOK } from '../shared/ticho.js';

export const NS_FOLDS =  (
    NASTAVENIE_SEKCIE.filter((k) => k !== 'appka')
);

const vlastneStav = () => ({
    vlastne:  (null),
    server: SERVER_ZACIATOK,
    ine:  ({}),
    zasuvkyUi:  ({
        uklada: false,
        chyba: null,
        pridana: null,
        zmaz: null,
    }),
    vlastnaSkript:  ({ stav: 'nic', text: '', schranka: false }),
});

const appkaStart = () => ({
    shareSettings: false,
    shareKiosk: false,
    sharePecat: null,
    shareKioskFail: false,
    odhlasenie: ODHLASENIE_START,
});

const vetranieStart = (vetranieOznam = false) => ({
    vetranieOznam,
    vetranieOznamStav:  (null),
    vetranieStav:  (null),
});

const opravaStart = ({ zachranene = null, nahrady = {} }) => ({
    zachranene,
    nahrady,
    opravaBublina:  (null),
});

const telefon = ({
    oznamenia = oznameniaDefault(),
    oznamStav =  ('ok'),
    doma = domaDefault(),
    bezi = [],
    bojlerOznam = false,
    bojlerTerminOznam = false,
    teplomer = { on: false, ip: '' },
    autoOznam = { z: false, k: false },
    klimaNast = { ip: '' },
    zasuvkaOznam = false,
    izbaPohodlie = { ...IZBA.pohodlie },
}) => ({
    oznamenia,
    oznamStav,
    doma,
    bezi,
    koniecOznam:  (null),
    vecNavrh:  (null),
    vecBublina:  (null),
    cenyBublina: false,
    bojler: null,
    ucenie: null,
    autoDen: null,
    autoNabija: null,
    autoOznam,
    autoOznamStav:  (null),
    bojlerSkript:  ({ stav: 'nic', text: '', schranka: false }),
    bojlerRezim:  (null),
    bojlerHranica:  (null),
    bojlerTermin:  (null),
    bojlerOznam,
    teplomer,
    bojlerOznamStav:  (null),
    bojlerTerminOznam,
    bojlerTerminOznamStav:  (null),
    klima:  (null),
    klimaNast,
    klimaCiel:  (null),
    klimaSkript:  ({ stav: 'nic', text: '', schranka: false }),
    zasuvky:  ({}),
    behyDni:  ({}),
    zasuvkaOznam,
    zasuvkaOznamStav:  (null),
    zasuvkaSkript:  ({ stav: 'nic', text: '', schranka: false }),
    ...vlastneStav(),
    svetlo:  (null),
    svetloAdresa: '',
    svetloChyba:  (false),
    svetloKopia:  ('nic'),
    izba:  (null),
    izbaAdresa: '',
    izbaKopia:  ('nic'),
    izbaPohodlie,
    izbaParuje:  ('nic'),
    vonku:  (null),
    vonkuKluc: '',
    vonkuKopia:  ('nic'),
    vonkuText: '',
});

const radarStart = ({ radarOblaky = true, rychlost = 1 }) => ({
    radarRozsah:  ('2h'),
    radarOblaky,
    rychlost,
    radarHra: false,
    radarStav:  ('nacitavam'),
    radarHotovo: false,
    radarBezModelu: false,
    radarObnovuje: false,
    radarZasek: false,
    radarTeraz:  (null),
    radarMeska:  (null),
});

export function initialState(
    now,
    {
        saved,
        site,
        dayLog,
        online,
        ranna,
        trasy = null,
        incoming = null,
        linkError = null,
        look = DEFAULT_LOOK,
        layout = 'narrow',
        pristup = null,
        pripojPamat = {},
        ...phone
    },
) {
    const start = saved || (site ? typicalSettings(site) : emptySettings());
    const known = saved ? 'elektraren' : site ? 'poloha' : 'nic';
    return {
        now,
        ...panelChange(PANELS[0], PANELS[0]),
        layout,
        known,
        site: start.site,
        plant: start.plant,
        tariff: start.tariff,
        zdroj: start.zdroj,
        pristup,
        pv: null,
        pokusAt: 0,
        forecast: null,
        loading: true,
        dayLog,
        ranna,
        trasy,
        weekDay: 0,
        weekHour: null,
        weekCell: null,
        domDnes: null,
        statsPeriod:  ('dnes'),
        ...radarStart(phone),
        online,
        incoming,
        linkError,
        voice: look.voice,
        liveSky: look.liveSky,
        ...appkaStart(),
        parts: {},
        meranieBublina:  (''),
        spatBublina: false,
        ...opravaStart(phone),
        ...telefon(phone),
        ...vetranieStart(phone.vetranieOznam),
        ...setupInit(start, known, pripojPamat),
    };
}

export function panelChange(from, to) {
    return {
        panel: to,
        panelDir:  (PANELS.indexOf(to) < PANELS.indexOf(from) ? -1 : 1),
        mzCas:  (null),
        mzHra: false,
        tzVec:  (null),
        tzDen: 0,
        tzOziv:  (null),
        tzChip:  (null),
        mzChip:  (null),
        weekDetail:  (null),
        appSheet:  (null),
        nsOpen:  (null),
        stavTip: false,
    };
}

export function zOznamenia(state, ciel) {
    return { ...panelChange(state.panel, 'terazky'), tzOziv: ciel };
}

export function layoutOf(width) {
    return width >= LAYOUT_PX.wide ? 'wide' : width >= LAYOUT_PX.medium ? 'medium' : 'narrow';
}

export const COLUMNS =  (['mozem', 'terazky', '7dni']);

export const isColumn = (panel) => COLUMNS.some((c) => c === panel);

export const dashboard = (state) => state.layout !== 'narrow' && isColumn(state.panel);

export const shows = (state, panel) => panel === state.panel || (dashboard(state) && isColumn(panel));

export const PARTS =  (['sedem', 'radar', 'statistika', 'nastavenie']);

export const partOf = (panel) =>
    panel === '7dni' ? 'sedem' : panel === 'radar' || panel === 'statistika' || panel === 'nastavenie' ? panel : null;

export function ready(state, panel) {
    const part = partOf(panel);
    return !part || state.parts[part] === 'ok';
}

export function neededParts(state) {
    const shown = PANELS.filter((p) => shows(state, p)).map(partOf);
    return PARTS.filter((part) => shown.includes(part) || (part === 'nastavenie' && (!!state.incoming || !!state.linkError)));
}

export function navStep(state) {
    return {
        panel: state.panel,
        detail: state.weekDetail,
        setup: state.setupStep,
        roof: state.setupRoof,
        sheet: state.appSheet,
        fold: state.nsOpen,
        vec: state.tzVec,
        chip: state.tzChip,
        trieda: state.mzChip,
        ...(dashboard(state) ? { dash:  (true) } : {}),
    };
}

export function sameNavStep(a, b) {
    return (a.panel === b.panel || (!!a.dash && !!b.dash)) && ROVNAKE_V_KROKU.every((k) => a[k] === b[k]);
}

const ROVNAKE_V_KROKU = ['detail', 'setup', 'roof', 'sheet', 'fold', 'vec', 'chip', 'trieda'];

const weekDetailOf = (panel, dash, detail) => ((panel === '7dni' || dash) && (detail === 'day' || detail === 'week') ? detail : null);

const appSheetOf = (panel, sheet) =>
    (panel === 'nastavenie' &&
        (sheet === 'share' || sheet === 'reset' || sheet === 'odznova' || sheet === 'odhlas' ? sheet : nsOkno(sheet))) ||
    null;

const nsFoldOf = (panel, fold) => (panel === 'nastavenie' && NS_FOLDS.find((f) => f === fold)) || null;

const tzVecOf = (panel, dash, vec) =>
    ((panel === 'terazky' || dash) &&
        (MOZEM_ITEMS.find((i) => i.id === vec)?.id ??
            (vec === 'zasuvky' || klucOkna(typeof vec === 'string' ? vec : null) ? String(vec) : null))) ||
    null;

const tzChipOf = (panel, dash, chip) =>
    (panel === 'terazky' || dash) && (chip === 'tok' || chip === 'svetlo' || chip === 'vonku') ? chip : null;

const mzChipOf = (panel, dash, trieda) => ((panel === 'mozem' || dash) && MZ_CHIPS.find((c) => c === trieda)) || null;

const MZ_CHIPS = ['dnes', 'zajtra', ...BUBLINY];

function setupPlaceOf(setup = null, roof = 0) {
    const s = setup === null ? null : SETUP_STEPS.find((x) => x === setup);
    if (s === undefined || !Number.isInteger(roof) ||  (roof) < 0) return null;
    return { setup: s, roof:  (roof) };
}

const dashOf = (panel, dash) => (dash === true && isColumn(panel) ? { dash: true } : {});

export function navStepOf(raw) {
    if (typeof raw === 'string') raw = { panel: raw };
    if (!raw || typeof raw !== 'object') return null;
    const { panel, detail, setup, roof, sheet, fold, vec, chip, trieda, dash } =
 (raw);
    const p = PANELS.find((x) => x === panel);
    const place = setupPlaceOf(setup, roof);
    if (!p || !place) return null;
    const d = dashOf(p, dash);
    const inDash = !!d.dash;
    return {
        panel: p,
        detail: weekDetailOf(p, inDash, detail),
        ...place,
        sheet: appSheetOf(p, sheet),
        fold: nsFoldOf(p, fold),
        vec: tzVecOf(p, inDash, vec),
        chip: tzChipOf(p, inDash, chip),
        trieda: mzChipOf(p, inDash, trieda),
        ...d,
    };
}

export const navStepFrom = (raw) => navStepOf(raw && typeof raw === 'object' ?  (raw).step : null);

export const navPrevFrom = (raw) => navStepOf(raw && typeof raw === 'object' ?  (raw).prev : null);

export function navChange(state, step) {
    const endsEdit = step.setup === null || step.setup === 'suhrn';
    const panel = !!step.dash && dashboard(state) ? state.panel : step.panel;
    return {
        ...panelChange(state.panel, panel),
        mzCas: panel === state.panel ? state.mzCas : null,
        mzHra: panel === state.panel ? state.mzHra : false,
        weekDetail: step.detail,
        setupStep: step.setup,
        setupRoof: step.roof,
        appSheet: step.sheet,
        nsOpen: step.fold,
        tzVec: step.vec,
        tzDen: panel === state.panel ? state.tzDen : 0,
        tzChip: step.chip,
        mzChip: step.trieda,
        ...(endsEdit ? { setupReturn:  (null) } : {}),
    };
}
