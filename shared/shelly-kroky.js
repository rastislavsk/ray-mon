const TREBA = {
    bojler: [
        'Potrebuješ zásuvku Shelly, ktorá vie skripty (Gen2 a novšie), meria príkon a znesie príkon bojlera. Bojler musí mať vlastný termostat.',
        'Potrebujete zásuvku Shelly, ktorá vie skripty (Gen2 a novšie), meria príkon a znesie príkon bojlera. Bojler musí mať vlastný termostat.',
    ],
    zasuvka: [
        'Potrebuješ zásuvku Shelly, ktorá vie skripty (Gen2 a novšie), meria príkon a znesie príkon spotrebiča.',
        'Potrebujete zásuvku Shelly, ktorá vie skripty (Gen2 a novšie), meria príkon a znesie príkon spotrebiča.',
    ],
    wallbox: [
        'Potrebuješ Shelly 3EM, ktoré vie skripty (Gen3). Do rozvádzača ho montuje elektrikár.',
        'Potrebujete Shelly 3EM, ktoré vie skripty (Gen3). Do rozvádzača ho montuje elektrikár.',
    ],
    shelly: ['Potrebuješ Shelly, ktoré vie skripty (Gen2 a novšie).', 'Potrebujete Shelly, ktoré vie skripty (Gen2 a novšie).'],
};

const ADRESA = [
    'Adresu Shelly v domácej sieti nájdeš v appke Shelly v informáciách o zariadení. Telefón či počítač musí byť na tej istej Wi-Fi.',
    'Adresu Shelly v domácej sieti nájdete v appke Shelly v informáciách o zariadení. Telefón či počítač musí byť na tej istej Wi-Fi.',
];

const HESLO = [
    'V Shelly zapni heslo (Settings › Authentication). Skript nesie kľúč tvojej domácnosti: nikomu ho neposielaj a pred predajom Shelly ho zmaž.',
    'V Shelly zapnite heslo (Settings › Authentication). Skript nesie kľúč vašej domácnosti: nikomu ho neposielajte a pred predajom Shelly ho zmažte.',
];

export const krokyShelly = (druh, vlastne) => [TREBA[druh], ADRESA, ...vlastne, HESLO];
