export const PASMO = 'Europe/Bratislava';

export const PANELY_ODBORNE = {
    systemEfficiency: 0.88,
    tempCoefPctPerC: -0.41,
    noctC: 45,
    albedo: 0.2,
};

export const TYPICAL_PLANT = { ...PANELY_ODBORNE, strings: [{ panels: 12, azimuthDeg: 180, tiltDeg: 35 }], panelWp: 435, acLimitKw: 5 };

export const SETTINGS_LIMITS = {
    maxStrings: 3,
    panels: { min: 1, max: 200 },
    panelWp: { min: 100, max: 800 },
    acLimitKw: { min: 0.3, max: 100 },
    tiltDeg: { min: 0, max: 90 },
    elevationM: { min: -500, max: 6000 },
    siteNameMax: 100,
    dcAcWarnRatio: 1.3,
    totalKwp: { min: 0.1, max: 480 },
};

export const SETUP = {
    panelWpChoices: [400, 410, 435, 450, 500],
    acChoices: [3, 5, 6, 8, 10, 12, 15, 20],
    guessPanelWp: 430,
    newRoof: { panels: 10, tiltDeg: 35 },
    compassStepDeg: 45,
};

export const SEARCH_DEBOUNCE_MS = 350;

export const SHARE_HASH_KEY = 'nastavenie';

export const SHARE_LINK_VERSION = 5;

export const SETTINGS_STORAGE_KEY = 'elektraren-v1';

export const OPRAVA_STORAGE_KEY = 'oprava-v1';

export const SITE_STORAGE_KEY = 'poloha-v1';

export const PANELS =  (['terazky', 'mozem', 'radar', '7dni', 'statistika', 'nastavenie']);

export const NASTAVENIE_SEKCIE =  (['elektraren', 'doma', 'ucenie', 'oznamenia', 'vzhlad', 'appka']);

export const LAYOUT_PX = { medium: 1024, wide: 1280 };

export const MINUTES_PER_DAY = 1440;

export const DAYLIGHT_PAD_MIN = 60;

export function installedKw(plant) {
    return (plant.strings.reduce((sum, s) => sum + s.panels, 0) * plant.panelWp) / 1000;
}

export const CLEAR_SKY = { tau: 0.8, dhiFraction: 0.12 };

export function acClips(plant) {
    return installedKw(plant) > plant.acLimitKw * SETTINGS_LIMITS.dcAcWarnRatio;
}

function maxOutputKw(plant) {
    return Math.min(installedKw(plant), plant.acLimitKw);
}

const REF_KW = 10;
const POWER_THRESHOLDS_REF = {
    lowKw: 2,
    highKw: 4,
    marginKw: 1.5,
    weakPeakKw: 1.2,
};

export function powerThresholds(plant) {
    const scale = maxOutputKw(plant) / REF_KW;
    return {
        lowKw: POWER_THRESHOLDS_REF.lowKw * scale,
        highKw: POWER_THRESHOLDS_REF.highKw * scale,
        marginKw: POWER_THRESHOLDS_REF.marginKw * scale,
        weakPeakKw: POWER_THRESHOLDS_REF.weakPeakKw * scale,
    };
}

export const FORECAST_API_DAYS = 9;
export const FORECAST_PAST_DAYS = 1;
export const FORECAST_DAYS_SHOWN = 7;
export const WEATHER_CACHE_MS = 55 * 60 * 1000;
export const WEATHER_KEEP_MS = 12 * 60 * 60 * 1000;

export function geocodeUrl(query) {
    return `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=6&language=sk&format=json`;
}

export const OPEN_METEO_RADIATION = {
    ghi: 'shortwave_radiation_instant',
    dni: 'direct_normal_irradiance_instant',
    dhi: 'diffuse_radiation_instant',
};

export function openMeteoUrl(site) {
    const R = OPEN_METEO_RADIATION;
    return (
        'https://api.open-meteo.com/v1/forecast' +
        `?latitude=${site.lat}&longitude=${site.lon}` +
        `&hourly=${R.ghi},${R.dni},${R.dhi},temperature_2m,cloud_cover,precipitation,snowfall,relative_humidity_2m` +
        `&forecast_days=${FORECAST_API_DAYS}&past_days=${FORECAST_PAST_DAYS}&timezone=UTC`
    );
}

export const PREBYTKY = ['nic', 'vykup', 'vb'];

export const TARIFA_ZLOZKY = { odberKwh: 4000, kwhMax: 1000000, poplatokMax: 100000 };

export const PRIPOMIENKA_CIEN = { predDni: 7, poDni: 7, hodinaMin: 9 * 60, cerstveDni: 14, maxDopreduDni: 430 };

export const PRICE_LEVELS = ['lacna', 'bezna', 'draha'];

export const LEVEL_TIER = { lacna: 'amber', bezna: 'grey', draha: 'red' };

export const TARIFF_LIMITS = {
    maxBands: 4,
    maxSchedules: 4,
    maxChanges: 24,
    stepMin: 15,
    nameMax: 16,
    priceMax: 10,
};

export const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];
export const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export const TARIFF = {
    currency: '€',
    bands: [
        { id: 'nt', name: 'NT', level: 'lacna', price: null },
        { id: 'vt', name: 'VT', level: 'draha', price: null },
    ],
    schedules: [
        {
            days: ALL_DAYS,
            months: ALL_MONTHS,
            changes: [
                { from: '00:00', band: 'nt' },
                { from: '07:30', band: 'vt' },
                { from: '08:30', band: 'nt' },
                { from: '09:30', band: 'vt' },
                { from: '10:30', band: 'nt' },
                { from: '20:30', band: 'vt' },
                { from: '21:30', band: 'nt' },
                { from: '22:30', band: 'vt' },
                { from: '23:30', band: 'nt' },
            ],
        },
    ],
};

export const TARIFF_TEMPLATES = {
    jedna: {
        currency: '€',
        bands: [{ id: 'j', name: 'Cena', level: 'bezna', price: null }],
        schedules: [{ days: ALL_DAYS, months: ALL_MONTHS, changes: [{ from: '00:00', band: 'j' }] }],
    },
    dvoj: {
        currency: '€',
        bands: [
            { id: 'nt', name: 'NT', level: 'lacna', price: null },
            { id: 'vt', name: 'VT', level: 'draha', price: null },
        ],
        schedules: [
            {
                days: ALL_DAYS,
                months: ALL_MONTHS,
                changes: [
                    { from: '00:00', band: 'nt' },
                    { from: '06:00', band: 'vt' },
                    { from: '22:00', band: 'nt' },
                ],
            },
        ],
    },
    viac: {
        currency: '€',
        bands: [
            { id: 'p3', name: 'Mimo špičky', level: 'lacna', price: null },
            { id: 'p2', name: 'Bežné', level: 'bezna', price: null },
            { id: 'p1', name: 'Špička', level: 'draha', price: null },
        ],
        schedules: [
            {
                days: ALL_DAYS,
                months: ALL_MONTHS,
                changes: [
                    { from: '00:00', band: 'p3' },
                    { from: '08:00', band: 'p2' },
                    { from: '10:00', band: 'p1' },
                    { from: '14:00', band: 'p2' },
                    { from: '18:00', band: 'p1' },
                    { from: '22:00', band: 'p2' },
                ],
            },
        ],
    },
};

export const CURRENCIES = ['€', 'Kč', '£', 'zł', 'Ft', '$'];

export const MENA_NASOBOK = { '€': 1, Kč: 25, '£': 1, zł: 4.5, Ft: 400, $: 1 };

export const DEVICES = [
    { name: 'Práčka', powerKw: 2, cheapGrid: false, weakDay: true },
    { name: 'Sušička', powerKw: 1.5, cheapGrid: false, weakDay: false },
    { name: 'Umývačka', powerKw: 1.5, cheapGrid: false, weakDay: false },
    { name: 'Auto', powerKw: 11, cheapGrid: true, weakDay: true },
    { name: 'Bojler', powerKw: 2, cheapGrid: true, weakDay: true },
];

export const NABIJACKA_KW =  (DEVICES.find((d) => d.name === 'Auto')).powerKw;

export const HOUSE_BASE_KW = 0.4;

export const PLAN_ZIVE = {
    oknoMin: 60,
    minKw: 0.3,
    minBodov: 3,
    kMin: 0.3,
    kMax: 1.5,
    prah: 0.15,
    plnaMin: 60,
    doMin: 180,
    meranieMin: 15,
    domMin: 0.1,
    domMax: 4,
};

export const MENIC_STOJI = 0.01;

export const MOZEM_ITEMS = [
    { id: 'pracka', device: 'Práčka', runMin: 120, runKwh: 1, heat: [[0, 20]] },
    {
        id: 'umyvacka',
        device: 'Umývačka',
        runMin: 150,
        runKwh: 1.1,
        heat: [
            [0, 15],
            [120, 135],
        ],
    },
    { id: 'susicka', device: 'Sušička', runMin: 90, runKwh: 2.2, heat: [[0, 90]] },
    { id: 'auto', device: 'Auto', runMin: null, runKwh: null, heat: null },
    { id: 'bojler', device: 'Bojler', runMin: 60, runKwh: 2, heat: [[0, 60]] },
];

export const PLAN_DNA = {
    order: ['pracka', 'susicka', 'umyvacka', 'bojler'],
    after:  ({ susicka: 'pracka' }),
    zoSiete: 0.42,
    devices: ['pracka', 'umyvacka', 'susicka'],
    lacnaMinMin: 60,
    betterKwh: 0.1,
};

export const AUTO_SLNKO = { minKw: 1.4, vecerMin: 15 };
export const AUTO_DEN_STORAGE_KEY = 'auto-den-v1';

export const AUTO_NABIJA = {
    zapW: 500,
    vypW: 100,
    potvrdenie: 2,
    pauzaMin: 20,
    tichoMin: 15,
    ozyvaMin: 10,
    bodKrokMin: 5,
    bodyDni: 2,
    dni: 14,
    maxBehov: 80,
    nocOd: 22,
    nocDo: 6,
};
export const SLNKO_SPOTREBICOV = { poradie: ['klima', 'bojler', 'zasuvky', 'auto'], platnostMin: 10 };
export const AUTO_OZNAM_STORAGE_KEY = 'auto-oznam-v1';
export const PANEL_DNI = 14;

export const PREDPOVED_HODINY = { od: 6, do: 22 };

export const DEN_TRIEDA = { reserve: 2 / 3 };

export const RANNA_TRIEDA_STORAGE_KEY = 'ranna-trieda-v1';

export const TRASY_STORAGE_KEY = 'trasy-v1';

export const BOJLER = {
    zapKw: 2.3,
    vypKw: 2.0,
    potvrdenia: 2,
    minChodMin: 15,
    minPauzaMin: 10,
    tichoMin: 15,
    zaostavaMin: 4.5,
    hotovoW: 50,
    krokKw: 0.1,
    minKw: 0.5,
    maxKw: 5,
    medzeraKw: 0.2,
    riadenyHod: 24,
    teplomerId: 100,
    teplomerS: 5,
    teplomerPauzaMin: 15,
    poistkaMin: 20,
    vodaKrokMin: 5,
    vodaDni: 7,
    vodaMinC: 40,
    vodaMaxC: 75,
    vodaStartC: 55,
    vodaHystC: 5,
    qMin: TARIFF_LIMITS.stepMin,
};

export const BOJLER_CIDLO = { ohrevC: 12, minHreje: 60, pohybC: 2, vratC: 5, oknoH: 24 };

export const BOJLER_TICHO = { min: 60 };

export const TICHO_ZARIADENI = { serverMin: 3, ukazDni: 7, zlucMin: 2, behMaxH: 24 };

export const BOJLER_TERMIN = {
    predvolenyMin: 1080,
    krokMin: 30,
    odMin: 360,
    doMin: 1320,
    cielC: 60,
    rezerva: 1.2,
    rezervaMin: 15,
    rychlostC: 8,
    behov: 10,
    minBehov: 3,
    minUsekMin: 15,
    minRastC: 1,
    rychlostMin: 1,
    rychlostMax: 40,
    whNaLiterC: 1.163,
    objemKrokL: 10,
    objemMinL: 30,
    objemMaxL: 300,
    objemStartL: 150,
    stvrtMin: TARIFF_LIMITS.stepMin,
    posielanieMin: 15,
    neistota: 0.8,
    korekciaOdKw: 0.3,
    korekciaMax: 1.5,
    korekciaMin: 180,
    strataC: 0.4,
    nestihneMin: 10,
};

export const BOJLER_M2 = {
    whNaLiterC: 1.163,
    studenaC: 13,
    studenaRozsah: [8, 18],
    studenaDni: 30,
    studenaMinDni: 7,
    okolieC: 20,
    kWnaC: 2,
    stratyMaxC: 1,
    kRozsah: [0.5, 6],
    pokojMinH: 4,
    ucenie: 0.3,
    kotvaC: 1,
    odberC: 15,
    odberMin: 30,
    podielPodCidlom: 0.33,
    rozchodPodiel: 0.33,
    nedohriataPodiel: 0.99,
    drobneWhH: 30,
    dni: 60,
    polcasDni: 14,
    pohodlie: 0.3,
    oknoMin: 60,
    kvantil: 0.9,
    rezervaWh: 1000,
    rezervaStartWh: 2000,
    istychDni: 14,
    minVikend: 4,
    horizontH: 36,
    slnkoC: 75,
    slnkoMinC: 50,
    slnkoMaxC: 90,
    slnkoKrokC: 5,
    slnkoPodiel: 0.9,
    slnkoVypPodiel: 0.5,
    cielC: 60,
    maxW: 4000,
    historiaKrokMin: 5,
    historiaH: 48,
    najnizsiaC: 45,
    najnizsiaMinC: 30,
    najnizsiaMaxC: 60,
    najnizsiaKrokC: 5,
    stabilMin: 3,
    startDoMin: 7,
    slnkoPlanPodiel: 0.5,
    slnkoOverPodiel: 0.5,
    slnkoDrzPodiel: 0.25,
    korekciaUcenie: 0.5,
    korekciaKrok: 0.25,
};

export const REZIMY_M2 = ['istota', 'ucenie'];

export const KLIMA = {
    hodinyMin: 15,
    rokMin: 60,
    getS: 5,
    jednotkaWh: 100,
    bodKrokMin: 5,
    bodyDni: 7,
    tichoMin: 5,
    ukazHod: 24,
    minC: -40,
    maxC: 60,
    uciDni: 14,
};

export const KLIMA_RIADENIE = {
    cielC: 20.5,
    cielMin: 18,
    cielMax: 24,
    cielKrok: 0.5,
    pasmoC: 0.5,
    minDni: 5,
    stempC: [18, 28],
    krokC: 0.5,
    krokMin: 30,
    dopreduH: 12,
    maxDopreduC: 1,
    izbaKrat: 2,
    maxIzbaC: 1.5,
    prihriatOd: 17 * 60,
    prihriatC: 0.5,
    chladnejsieC: 2,
    nocOd: 21 * 60,
    nocDo: 5 * 60,
    nestihaMin: 60,
    nocRezervaC: 0.3,
    automatMin: 120,
    chladicNaHz: 0.04,
    riziko: [0.1, 0.25],
    pravidla: 2,
    hzNaKw: 56,
    zaznamDni: 14,
    zaznamMax: 1500,
};

export const VETRANIE = {
    oknoMin: 20,
    pokles: [2, 2],
    spolu: [2, 2],
    drziMin: 60,
    rast: [3, 4],
    odstupMin: 60,
    navratMin: 120,
    maxOtazok: 6,
    pytatOd: 7 * 60,
    pytatDo: 21 * 60,
    maxMin: 60,
    spojMin: 30,
    dni: 21,
    maxPripadov: 300,
    ttlS: 6 * 3600,
    cache: 'ray-mon-vetranie',
    pecat: 'vetranie-pecat.json',
};

export const SVETLO = {
    ctMin: 2700,
    ctMax: 6500,
    prechodS: 0.5,
    jasMin: 1,
    posielanieMs: 150,
    obnovaMs: 2000,
    odpovedMs: 2500,
    overMs: 60000,
    znovaMs: 10000,
};

export const IZBA = {
    tichoMin: 240,
    parujMin: 5,
    bodMin: 5,
    bodyHod: 48,
    pohodlie: { tOd: 20, tDo: 24, rhOd: 40, rhDo: 60 },
    rozsah: { t: [10, 30], rh: [20, 80] },
    mapa: { t: [19, 22], rh: [35, 65] },
};

export const VONKU = {
    tichoMin: 15,
    bodMin: 5,
    bodyHod: 48,
    medzeraMin: 20,
    maxBran: 5,
    branaDni: 7,
    maxPaketov: 12,
    signal: [-72, -86],
    minC: -40,
    maxC: 60,
};

export const MOZEM_GROUPS = [
    { id: 'velke', items: ['pracka', 'umyvacka', 'susicka'], size: 'wide' },
    { id: 'bojler', items: ['bojler'], size: 'wide' },
];

export const OLD_STORAGE_KEYS = ['spustenia-v1', 'prva-karta-v1', 'teraz-den-v1', 'historia-v1'];

export const DAYLOG = { limit: 400, fromMin: 180 };
export const DAYLOG_STORAGE_KEY = 'dni-v1';

export const RADAR_STORAGE_KEY = 'radar-v1';
export const RADAR_MODEL_STORAGE_KEY = 'radar-model-v1';

export const VOICES =  (['drzy', 'slusny']);

export const LOOK_STORAGE_KEY = 'vzhlad-v1';

export const WEATHER_STORAGE_KEY = 'pocasie-v1';

export const PRISTUP = { odmietnutia: 2, skusMs: 60 * 60 * 1000, pripomenutMs: 7 * 24 * 60 * 60 * 1000 };
export const PRISTUP_STORAGE_KEY = 'pristup-v1';

export const MERANIE_STORAGE_KEY = 'meranie-v1';

export const ZARIADENIA_STORAGE_KEY = 'zariadenia-v1';

export const SUCTY_STORAGE_KEY = 'sucty-v1';

export const ADRESA_SESSION_KEY = 'adresa-v1';

export const VLASTNA_HASH_KEY = 'vlastna';

export const VYMAZANE_STORAGE_KEY = 'vymazane-v1';

export const OZNAMENIA_STORAGE_KEY = 'oznamenia-v1';
export const ODBER_STORAGE_KEY = 'odber-v1';
export const ODBER_ZMENA_STORAGE_KEY = 'odber-zmena-v1';

export const DOMA_STORAGE_KEY = 'doma-v1';

export const DOMACNOST_STORAGE_KEY = 'domacnost-v1';

export const BOJLER_STORAGE_KEY = 'bojler-v1';

export const TEPLOMER_STORAGE_KEY = 'teplomer-v1';

export const PRIPOJ_PAMAT_STORAGE_KEY = 'pripoj-pamat-v1';

export const KLIMA_STORAGE_KEY = 'klima-v1';

export const IZBA_STORAGE_KEY = 'izba-v1';

export const BEZI = {
    veci: ['pracka', 'umyvacka', 'susicka'],
    zvysok: ['pracka', 'susicka'],
    minZvysokMin: 1,
    maxZvysokMin: 360,
    bublinaMs: 6000,
};
export const BEZI_STORAGE_KEY = 'bezi-v1';
export const ZASUVKA = {
    veci: ['pracka', 'susicka', 'umyvacka'],
    zapW: 10,
    potvrdenie: 2,
    drzanie: 2,
    minPodielWh: 0.1,
    pauzaMin: 5,
    dlhaPauzaMin: 30,
    podielNajkratsi: 0.7,
    najkratsiOdMin: 15,
    koniecW: { pracka: 3, susicka: 3 },
    poVypnuti: ['pracka'],
    typBehov: 10,
    typMinBehov: 3,
    minBehMin: 5,
    tichoMin: 30,
    ozyvaMin: 10,
};
export const ZASUVKY = { max: 5, ozyvaMin: 10, zapnutaW: 10, dni: 60, medzeraMin: 30, bodMin: 5, menoMax: 30, ucenieDni: 3 };
export const POCITADLO = { zasuvkaKw: 5, autoKw: 45, rezervaMin: 2 };
export const INE_SHELLY = { zapisMin: 5, platiMin: 15 };
export const ZASUVKA_OZNAM_STORAGE_KEY = 'zasuvka-oznam-v1';
export const VETRANIE_OZNAM_STORAGE_KEY = 'vetranie-oznam-v1';

export const BEZI_CAKA_STORAGE_KEY = 'bezi-caka-v1';
export const KONCE_STORAGE_KEY = 'konce-v1';

export const HISTORIA = { dni: 60, snimkaOdMin: 5 * 60 };
export const PREDPOVED_HIST_STORAGE_KEY = 'predpoved-hist-v1';
export const BEHY_HIST_STORAGE_KEY = 'behy-hist-v1';

export const UCENIE = {
    verzia: 3,
    polcasDni: 14,
    minDni: 5,
    minDniBojler: 3,
    minMerani: 6,
    minKw: 0.3,
    pomer: [0.2, 2],
    oprava: [0.5, 1.5],
    oblacnost: [30, 70],
    teploty: [5, 15],
    bojlerWh: [500, 15000],
};
export const KLIMA_STROJ = {
    tabulka: [
        [-15, 2.86, 1.08],
        [-10, 3.47, 1.13],
        [-5, 4.09, 1.18],
        [0, 4.7, 1.55],
        [6, 6.4, 1.63],
        [10, 6.98, 1.68],
    ],
    copPomer: 3.71 / 3.93,
    stropPomer: 7.7 / 6.4,
};
export const UCENIE_KLIMA = {
    zaklad: [8, 22],
    zakladKrok: 0.5,
    maxUa: 2,
    pamatH: 48,
    dniHodin: 30,
    chladOd: 22,
    minBodov: 144,
    minHodin: 18,
    oprava: [-5, 5],
    maxWh: 3000,
    bodov: 60,
    os: [-10, 25],
    riadky: [0, 10],
    znovaMin: 60,
};
export const UCENIE_OD_STORAGE_KEY = 'ucenie-od-v1';
export const UCENIE_WORKER_STORAGE_KEY = 'ucenie-worker-v1';
export const BOJLER_OZNAM_STORAGE_KEY = 'bojler-oznam-v1';
export const BOJLER_TERMIN_OZNAM_STORAGE_KEY = 'bojler-termin-oznam-v1';
export const CENY_VIDENE_STORAGE_KEY = 'ceny-videne-v1';
export const CENY_BUDIK_STORAGE_KEY = 'ceny-budik-v1';

export const STORAGE_KEYS = [
    SETTINGS_STORAGE_KEY,
    SITE_STORAGE_KEY,
    DAYLOG_STORAGE_KEY,
    LOOK_STORAGE_KEY,
    RADAR_STORAGE_KEY,
    RADAR_MODEL_STORAGE_KEY,
    WEATHER_STORAGE_KEY,
    PRISTUP_STORAGE_KEY,
    MERANIE_STORAGE_KEY,
    ZARIADENIA_STORAGE_KEY,
    SUCTY_STORAGE_KEY,
    VYMAZANE_STORAGE_KEY,
    OZNAMENIA_STORAGE_KEY,
    ODBER_STORAGE_KEY,
    ODBER_ZMENA_STORAGE_KEY,
    DOMA_STORAGE_KEY,
    BOJLER_STORAGE_KEY,
    BEZI_STORAGE_KEY,
    BEZI_CAKA_STORAGE_KEY,
    KONCE_STORAGE_KEY,
    BOJLER_OZNAM_STORAGE_KEY,
    BOJLER_TERMIN_OZNAM_STORAGE_KEY,
    PREDPOVED_HIST_STORAGE_KEY,
    BEHY_HIST_STORAGE_KEY,
    UCENIE_OD_STORAGE_KEY,
    UCENIE_WORKER_STORAGE_KEY,
    RANNA_TRIEDA_STORAGE_KEY,
    TRASY_STORAGE_KEY,
    AUTO_DEN_STORAGE_KEY,
    AUTO_OZNAM_STORAGE_KEY,
    VETRANIE_OZNAM_STORAGE_KEY,
    KLIMA_STORAGE_KEY,
    IZBA_STORAGE_KEY,
    PRIPOJ_PAMAT_STORAGE_KEY,
    CENY_VIDENE_STORAGE_KEY,
    CENY_BUDIK_STORAGE_KEY,
    DOMACNOST_STORAGE_KEY,
    OPRAVA_STORAGE_KEY,
];

export const EVERYDAY = { ebikeKmPerKwh: 100, ebikeDenKm: 20, evKmPerKwh: 6 };

const MESIAC_KM = 384400;

export const TRASY = {
    osrmUrl: 'https://router.project-osrm.org/table/v1/driving/',
    najviacMiest: 90,
    dosahKm: 4000,
    prichytenieM: 5000,
    tolerancia: 0.15,
    zemOdKm: 5000,
    zemKm: 40075,
    mesiacKm: MESIAC_KM,
    milniky: [
        { id: 'route66', km: 3940 },
        { id: 'transsib', km: 9289 },
    ],
    vesmir: [
        { id: 'mesiac', km: MESIAC_KM },
        { id: 'mesiacSpat', km: 2 * MESIAC_KM },
        { id: 'webb', km: 1.5e6 },
        { id: 'venusa', km: 40e6 },
        { id: 'mars', km: 56e6 },
        { id: 'slnko', km: 149.6e6 },
    ],
};

export const CARBON = {
    gridG: 95,
    gridSource: 'Ember 2025',
    debtKgPerKwp: 1050,
    pvSource: 'IEA PVPS 2023',
    lifeYears: 30,
    yieldKwhPerKwp: 1150,
};

export const APP_URL = 'https://rastislavsk.github.io/ray-mon/';
export const WORKER_URL = 'https://ray-mon.rastislav-racek.workers.dev/';
export const WORKER_PV_PATH = '/pv';
export const WORKER_PV_URL = new URL(WORKER_PV_PATH, WORKER_URL).href;
export const WORKER_PRIPOJ_PATH = '/pripoj';
export const WORKER_PRIPOJ_URL = new URL(WORKER_PRIPOJ_PATH, WORKER_URL).href;
export const WORKER_OZNAMENIA_PATH = '/oznamenia';
export const WORKER_OZNAMENIA_URL = new URL(WORKER_OZNAMENIA_PATH, WORKER_URL).href;
export const WORKER_PRIPOMEN_PATH = '/pripomen';
export const WORKER_PRIPOMEN_URL = new URL(WORKER_PRIPOMEN_PATH, WORKER_URL).href;
export const WORKER_KONIEC_PATH = '/koniec';
export const WORKER_KONIEC_URL = new URL(WORKER_KONIEC_PATH, WORKER_URL).href;
export const WORKER_BOJLER_OZNAM_PATH = '/bojler-oznamenia';
export const WORKER_BOJLER_OZNAM_URL = new URL(WORKER_BOJLER_OZNAM_PATH, WORKER_URL).href;
export const PUSH_TEXT = { maxText: 200, maxDopreduH: 8, maxOdberov: 10 };
export const DORUCENIE = { znovaMin: [1, 5], programS: 6 * 3600, pushMs: 8000 };
export const WORKER_TELEFON_ELEKTRAREN_PATH = '/telefon-elektraren';
export const WORKER_TELEFON_ELEKTRAREN_URL = new URL(WORKER_TELEFON_ELEKTRAREN_PATH, WORKER_URL).href;
export const ODBERY = { cache: 'ray-mon-odbery', subor: 'odbery.json', znovaMs: 60000 };
export const WORKER_CENY_PATH = '/pripomienka-cien';
export const WORKER_CENY_URL = new URL(WORKER_CENY_PATH, WORKER_URL).href;
export const WORKER_ZDIELAJ_PATH = '/zdielaj';
export const WORKER_ZDIELAJ_URL = new URL(WORKER_ZDIELAJ_PATH, WORKER_URL).href;
export const ZDIELANIE = { platiDni: 7 };
export const WORKER_DOMACNOST_PATH = '/domacnost';
export const WORKER_DOMACNOST_URL = new URL(WORKER_DOMACNOST_PATH, WORKER_URL).href;
export const WORKER_TRASY_PATH = '/trasy';
export const WORKER_TRASY_URL = new URL(WORKER_TRASY_PATH, WORKER_URL).href;
export const WORKER_BOJLER_PATH = '/bojler';
export const WORKER_BOJLER_URL = new URL(WORKER_BOJLER_PATH, WORKER_URL).href;
export const WORKER_BOJLER_PECAT_PATH = '/bojler-pecat';
export const WORKER_BOJLER_PECAT_URL = new URL(WORKER_BOJLER_PECAT_PATH, WORKER_URL).href;
export const WORKER_CHYBA_PATH = '/chyba-appky';
export const WORKER_CHYBA_URL = new URL(WORKER_CHYBA_PATH, WORKER_URL).href;
export const WORKER_ODHLAS_PATH = '/odhlas';
export const WORKER_ODHLAS_URL = new URL(WORKER_ODHLAS_PATH, WORKER_URL).href;
export const ODHLASENIE = { pokusov: 3, oknoMin: 60, skriptDni: 7 };
export const WORKER_BOJLER_REZIM_PATH = '/bojler-rezim';
export const WORKER_BOJLER_REZIM_URL = new URL(WORKER_BOJLER_REZIM_PATH, WORKER_URL).href;
export const WORKER_BOJLER_HRANICA_PATH = '/bojler-hranica';
export const WORKER_BOJLER_HRANICA_URL = new URL(WORKER_BOJLER_HRANICA_PATH, WORKER_URL).href;
export const WORKER_BOJLER_TERMIN_PATH = '/bojler-termin';
export const WORKER_BOJLER_TERMIN_URL = new URL(WORKER_BOJLER_TERMIN_PATH, WORKER_URL).href;
export const WORKER_BOJLER_PLAN_PATH = '/bojler-plan';
export const WORKER_BOJLER_PLAN_URL = new URL(WORKER_BOJLER_PLAN_PATH, WORKER_URL).href;
export const WORKER_BOJLER_TERMIN_OZNAM_PATH = '/bojler-termin-oznamenia';
export const WORKER_BOJLER_TERMIN_OZNAM_URL = new URL(WORKER_BOJLER_TERMIN_OZNAM_PATH, WORKER_URL).href;
export const WORKER_BOJLER_STAV_PATH = '/bojler-stav';
export const WORKER_BOJLER_STAV_URL = new URL(WORKER_BOJLER_STAV_PATH, WORKER_URL).href;
export const WORKER_AUTO_MERANIE_PATH = '/auto-meranie';
export const WORKER_AUTO_MERANIE_URL = new URL(WORKER_AUTO_MERANIE_PATH, WORKER_URL).href;
export const WORKER_AUTO_PATH = '/auto';
export const WORKER_AUTO_URL = new URL(WORKER_AUTO_PATH, WORKER_URL).href;
export const WORKER_AUTO_OZNAM_PATH = '/auto-oznamenia';
export const WORKER_AUTO_OZNAM_URL = new URL(WORKER_AUTO_OZNAM_PATH, WORKER_URL).href;
export const WORKER_KLIMA_PATH = '/klima';
export const WORKER_KLIMA_URL = new URL(WORKER_KLIMA_PATH, WORKER_URL).href;
export const WORKER_KLIMA_STAV_PATH = '/klima-stav';
export const WORKER_KLIMA_STAV_URL = new URL(WORKER_KLIMA_STAV_PATH, WORKER_URL).href;
export const WORKER_KLIMA_RIADENIE_PATH = '/klima-riadenie';
export const WORKER_KLIMA_RIADENIE_URL = new URL(WORKER_KLIMA_RIADENIE_PATH, WORKER_URL).href;
export const WORKER_VETRANIE_PATH = '/vetranie';
export const WORKER_VETRANIE_URL = new URL(WORKER_VETRANIE_PATH, WORKER_URL).href;
export const WORKER_VETRANIE_OZNAM_PATH = '/vetranie-oznamenia';
export const WORKER_VETRANIE_OZNAM_URL = new URL(WORKER_VETRANIE_OZNAM_PATH, WORKER_URL).href;
export const WORKER_SPOTREBIC_PATH = '/spotrebic';
export const WORKER_SPOTREBIC_URL = new URL(WORKER_SPOTREBIC_PATH, WORKER_URL).href;
export const WORKER_SPOTREBIC_OZNAM_PATH = '/spotrebic-oznamenia';
export const WORKER_SPOTREBIC_OZNAM_URL = new URL(WORKER_SPOTREBIC_OZNAM_PATH, WORKER_URL).href;
export const WORKER_ZASUVKA_PATH = '/zasuvka';
export const WORKER_ZASUVKA_URL = new URL(WORKER_ZASUVKA_PATH, WORKER_URL).href;
export const WORKER_ZASUVKY_PATH = '/zasuvky';
export const WORKER_ZASUVKY_URL = new URL(WORKER_ZASUVKY_PATH, WORKER_URL).href;
export const WORKER_SVETLO_PATH = '/svetlo';
export const WORKER_SVETLO_URL = new URL(WORKER_SVETLO_PATH, WORKER_URL).href;
export const WORKER_SVETLO_STAV_PATH = '/svetlo-stav';
export const WORKER_SVETLO_STAV_URL = new URL(WORKER_SVETLO_STAV_PATH, WORKER_URL).href;
export const WORKER_SVETLO_WS_PATH = '/svetlo-ws';
export const WORKER_IZBA_STAV_PATH = '/izba-stav';
export const WORKER_IZBA_STAV_URL = new URL(WORKER_IZBA_STAV_PATH, WORKER_URL).href;
export const WORKER_IZBA_WS_PATH = '/izba-ws';
export const WORKER_IZBA_PARUJ_PATH = '/izba-paruj';
export const WORKER_IZBA_PARUJ_URL = new URL(WORKER_IZBA_PARUJ_PATH, WORKER_URL).href;
export const WORKER_VONKU_PATH = '/vonku';
export const WORKER_VONKU_URL = new URL(WORKER_VONKU_PATH, WORKER_URL).href;
export const WORKER_VONKU_STAV_PATH = '/vonku-stav';
export const WORKER_VONKU_STAV_URL = new URL(WORKER_VONKU_STAV_PATH, WORKER_URL).href;
export const WORKER_HISTORIA_PATH = '/historia';
export const WORKER_HISTORIA_URL = new URL(WORKER_HISTORIA_PATH, WORKER_URL).href;
export const WORKER_BEZI_PATH = '/bezi';
export const WORKER_BEZI_URL = new URL(WORKER_BEZI_PATH, WORKER_URL).href;
export const WORKER_UCENIE_PATH = '/ucenie';
export const WORKER_UCENIE_URL = new URL(WORKER_UCENIE_PATH, WORKER_URL).href;
export const WORKER_RADAR_PATH = '/radar/';
export const WORKER_RADAR_URL = new URL(WORKER_RADAR_PATH, WORKER_URL).href;

export const RADAR = {
    s3: ['https://s3.waw3-1.cloudferro.com/openradar-24h/', 'https://object-store.os-api.cci1.ecmwf.int/openradar-24h-backup/'],
    stlpce: 3800,
    riadky: 4400,
    blokStlpce: 880,
    blokRiadky: 760,
    dosahKm: 250,
    zmensenie: 2,
    krokMin: 5,
    minulostMin: 120,
    buducnostMin: 120,
    pokusov: 5,
    subezne: 4,
    vlakien: 2,
    zverejnenieMin: 5,
    obnovaPokusMs: 60 * 1000,
    stiahnutieMs: 20000,
    meskaMin: 15,
    terazOkolie: 1,
    terazCakanieMs: 20000,
    bezDat: -9999000,
    cakanieMs: 30000,
    krokovZaS: 3,
    hodinZaS: 1,
    dbz: { od: 8, do: 60, prah: 9 },
    cistenie: { susedia: 6, ostrov: 40 },
    pohyb: { mriezka: 32, hladanie: 14, okno: 30, minEnergia: 1200, mierny: 20000, mierka: 20 },
    predpovedSlabne: 0.992,
    modelBodyX: 16,
    modelBodyY: 14,
    modelBodovNaDopyt: 300,
    detailBody: 8,
    detailKrokKm: 13,
    detailPrechod: 0.35,
    modelZjemnenie: 10,
    modelObnovaMs: 3 * 60 * 60 * 1000,
    satelit: {
        url: 'https://view.eumetsat.int/geoserver/ows',
        vrstva: 'msg_fes:clm',
        krokMin: 15,
        meskaMin: 20,
        sirka: 256,
        rozmaz: 2,
        prechodMin: 60,
    },
    farby: [
        { dbz: 8, farba: '#2b6cff', krytie: 0 },
        { dbz: 11, farba: '#2f7bff', krytie: 0.5 },
        { dbz: 20, farba: '#2b8cf5', krytie: 0.78 },
        { dbz: 26, farba: '#22b8f0', krytie: 0.86 },
        { dbz: 32, farba: '#34e0a1', krytie: 0.92 },
        { dbz: 39, farba: '#ffe14d', krytie: 0.96 },
        { dbz: 46, farba: '#ff7a2f', krytie: 1 },
        { dbz: 52, farba: '#ff2d6b', krytie: 1 },
        { dbz: 60, farba: '#ffd0f5', krytie: 1 },
    ],
    farbySneh: [
        { dbz: 8, farba: '#bcd4ff', krytie: 0 },
        { dbz: 10, farba: '#c7dcff', krytie: 0.55 },
        { dbz: 15, farba: '#dde9ff', krytie: 0.76 },
        { dbz: 21, farba: '#ffffff', krytie: 0.88 },
        { dbz: 27, farba: '#e6cfff', krytie: 0.94 },
        { dbz: 33, farba: '#c492ff', krytie: 1 },
        { dbz: 40, farba: '#9a5cff', krytie: 1 },
        { dbz: 52, farba: '#7a3cff', krytie: 1 },
    ],
    farbyZmiesane: [
        { dbz: 8, farba: '#f4b6e6', krytie: 0 },
        { dbz: 11, farba: '#f2a8e3', krytie: 0.5 },
        { dbz: 19, farba: '#ee93dc', krytie: 0.78 },
        { dbz: 27, farba: '#e57bd6', krytie: 0.9 },
        { dbz: 35, farba: '#d35fcb', krytie: 0.96 },
        { dbz: 44, farba: '#bb45bd', krytie: 1 },
        { dbz: 56, farba: '#9c2fa8', krytie: 1 },
    ],
    sneh: { cmNaMm: 0.7, minMm: 0.05, tSneh: 0, tDazd: 2, zmiesaneOd: 0.35, snehOd: 0.65, prechod: 0.03, zsA: 2000, zsB: 2 },
    vlocky: { bunkaPx: 18, ramenoPx: 3.4, hrubkaPx: 1, hustota: 0.8, krytie: 0.6 },
    mapa: {
        voda: 'rgba(5, 10, 30, 0.32)',
        hranica: 'rgba(255, 255, 255, 0.45)',
        cesta: 'rgba(255, 255, 255, 0.1)',
        text: '#a9b6cc',
        textOkraj: '#0d1422',
    },
    styl: 'https://tiles.openfreemap.org/styles/dark',
    zoom: 5.6,
    zdroj: 'Radar EUMETNET OPERA, CC BY 4.0, upravené · Oblaky: obsahuje upravené dáta EUMETSAT Meteosat · Model DWD ICON-EU, Open-Meteo, CC BY 4.0',
    maplibre: {
        js: 'https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/5.24.0/maplibre-gl.js',
        jsHash: 'sha512-rOFgoUgWaVi69JW1dzBu6PWF9xKW9rxYfY5u2SexFABHhWk0qUWkJoWNz4UuZRMvSXsNZG66+tU5B+HlwWF5kA==',
        css: 'https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/5.24.0/maplibre-gl.css',
        cssHash: 'sha512-KIMsMWIdnoG9OwZa+oaIafmbDonqck1UCmq+/zcUi2aaZ97N9QE6TqpTM+n36EO40HGh64hU/375zxtjx7WTyQ==',
    },
};
export function radarModelUrl(body) {
    const zoznam = (k) => body.map((b) => b[k].toFixed(3)).join(',');
    return (
        'https://api.open-meteo.com/v1/forecast' +
        `?latitude=${zoznam('lat')}&longitude=${zoznam('lon')}` +
        '&hourly=precipitation,cloud_cover,snowfall,temperature_2m&models=icon_eu&forecast_days=2&timeformat=unixtime&timezone=auto'
    );
}

export function radarSatelitUrl(o, ms) {
    const { url, vrstva, sirka } = RADAR.satelit;
    const obvod = 2 * Math.PI * 6378137;
    const mx = (x) => Math.round((x - 0.5) * obvod);
    const my = (y) => Math.round((0.5 - y) * obvod);
    const vyska = Math.round((sirka * (o.y1 - o.y0)) / (o.x1 - o.x0));
    return (
        `${url}?service=WMS&version=1.3.0&request=GetMap&layers=${vrstva}&styles=&crs=EPSG:3857` +
        `&bbox=${mx(o.x0)},${my(o.y1)},${mx(o.x1)},${my(o.y0)}&width=${sirka}&height=${vyska}&format=image/png` +
        `&time=${new Date(ms).toISOString().slice(0, 16)}:00Z`
    );
}

export const VYHLAD = { maxDni: 3 };

export const TYZDEN = { dni: 4, minPodiel: 0.25 };

export const DETAIL_DNA = {
    dazdIkonaMm: 3,
    dazdTextMm: 0.5,
    snehHod: 3,
    krokyKw: [1, 2, 5, 10],
    ciar: 5,
    vonMinKwh: 0.5,
    slnkoPodiel: 0.85,
    bezCasuMin: 1080,
    domObnovaMin: 15,
};

export const SEDEM_NADPIS = { napolyOd: 40, napolyDo: 60 };

export const KOPEC = { w: 142, h: 54, zaklad: 52, vyska: 46, minKw: 0.5 };

export const MAPA_TYZDNA = {
    w: 304,
    x: 24,
    y: 22,
    stlpec: 40,
    vyska: 344,
    riadokMax: 30,
    riadokPopisok: 22,
    hodinaPred: 7,
    menoY: 12,
    pctPod: 18,
    popisPod: 33,
    spodok: 36,
    minKwh: 0.05,
    bezVyroby: [8, 16],
    skala: 5,
    prazdna: 'rgba(255,255,255,.08)',
    stupne: [
        [70, 98, 132],
        [186, 150, 78],
        [255, 209, 102],
    ],
};

export const OZNAMENIA = {
    hours: [7, 8, 9],
    hour: 9,
    stepMin: 15,
    remindMaxH: 16,
    remindWindowMin: 20,
    jwtH: 12,
    timeoutMs: 15000,
    odberDni: 180,
    obnovDni: 30,
    vapidPublic: 'BN5f22u_HXM_8YkH2CWmaNESDDADrK5RfWog4dSGGNl8OVAywRlD6bRL_3lX6bP2xXLWut8K6YrwFJRIoqoFGac',
    pushHosts: ['fcm.googleapis.com', 'updates.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com'],
    maxEndpoint: 900,
    cache: 'ray-mon-oznamenia',
    mirror: 'oznamenia-nastavenie.json',
    reminders: 'oznamenia-pripomienky.json',
    vyhlad: 'oznamenia-vyhlad.json',
    klik: 'oznamenie',
    ozivCakaMs: 20000,
    ozivMs: 3000,
    bojler: 'bojler',
    auto: 'auto',
    ceny: 'ceny',
    vetranie: 'vetranie',
    ticho: 'ticho',
};

export const KIOSK = {
    hostSuffix: 'fusionsolar.huawei.com',
    apiPath: '/rest/pvms/web/kiosk/v1/station-kiosk-file',
    maxLinkLength: 2000,
};

export const REFRESH = {
    clockMs: 30 * 1000,
    dataMs: 60 * 1000,
};

export const TIMEOUT = {
    appMs: 15 * 1000,
};

export const VYROBCA_RETRY = { attempts: 2, delayMs: 500, timeoutMs: 5 * 1000 };

export const STALE_PV_MS = 20 * 60 * 1000;
export const MENIC_MLCI_MIN = 2 * 60;

export const SPAT = { bublinaMs: 2000 };

export const PRIPOJENIE_BUBLINA_MS = 5000;

export const BOJLER_ULOZENE_MS = 2500;

export const TERAZ_OKNA_SPANOK = { od: 0, do: 5 * 60 };

export const TERAZ_STLPCE = {
    pravy: ['bojler', 'auto', 'klima', 'zasuvky'],
};

export const STALE_PV_SUN_DEG = 5;

export const PREVIEW = {
    keyStepMin: 15,
};

export const DNES_OS = {
    krokMin: 5,
    prilepMin: 10,
};

export const PREHRAVANIE = {
    rychlosti:  ([1, 2, 3]),
    dnesHodinZaS: 0.5,
    maxKrokS: 0.1,
};

export const SWIPE = {
    minDistPx: 60,
    flickMs: 300,
};

export const DAY_PAGER = {
    lockPx: 9,
    axisRatio: 1.2,
    commit: 0.35,
    flickPxMs: 0.5,
    velocityMs: 80,
    rubberMax: 0.2,
    rubberK: 0.55,
    minMs: 180,
    maxMs: 280,
    gapPx: 16,
};

export const SKY = {
    riseH: 7,
    setH: 18.5,
    keys:  ([
        [0, '#030616', '#081028'],
        [5.5, '#0a1029', '#1c2147'],
        [7, '#4b5aa6', '#f0a98a'],
        [8.5, '#2f72c0', '#93c8ec'],
        [12, '#1767c9', '#4fa3e2'],
        [16, '#2864b4', '#cf9f6c'],
        [18, '#463a8a', '#e3804f'],
        [19.5, '#141947', '#433262'],
        [21, '#060a1f', '#0d1430'],
        [24, '#030616', '#081028'],
    ]),
    sumrak: {
        vecer:  ([
            [-6, 19.5],
            [-12, 21],
            [-18, 24],
        ]),
        rano:  ([
            [-18, 0],
            [-12, 3],
            [-6, 5.5],
        ]),
    },
    clearPct: 30,
    overcastPct: 70,
    cloudMix: { jasno: 0, polojasno: 0.45, zamracene: 0.78 },
    cloud: ['#5b6b82', '#98a5b5'],
    sivost: { jasno: 0, polojasno: 0, zamracene: 1 },
    offline: ['#4f555f', '#7f858e'],
    calm: ['#1a2740', '#2c3d5c'],
    shade: '#050a1e',
    shadeContrast: 4.6,
    navJas: 0.45,
    sklo: { farba: '#081028', min: 0.3, max: 0.65, svetlo: 0.3, kontrast: 1.5, od: 0.4 },
};

export const POCASIE = {
    dazdMm: 0.2,
    dazdSila: { slaby: 0.5, dazd: 2, silny: 4 },
    snehCm: 0.1,
    jasno: 0.7,
    zamracene: 0.3,
    istyPodiel: 0.15,
};

const dnesOkraj = 45;
const dnesMierka = 100 / (2 * Math.tan((dnesOkraj * Math.PI) / 360));
export const HVIEZDY = {
    magMax: 4,
    oblakyMag: 2,
    splnMag: 1,
    smer: 90,
    vyskaStredu: 35,
    sirka: 200,
    vyska: 112,
    stredY: 0.6875,
    mierka: 180 / Math.PI,
    minVyska: 3,
    krokMin: 4,
    mesiacR: 7.47,
    text: [
        { x: 75, od: 29, po: 88 },
        { x: 108, od: 93, po: 107 },
    ],
    dnes: {
        vyskaStredu: 0,
        sirka: 200,
        vyska: 2 * dnesMierka,
        stredY: 1,
        mierka: dnesMierka,
        text: [
            { x: 125, od: 38, po: 78 },
            { x: 80, od: 78, po: 92 },
        ],
    },
};
