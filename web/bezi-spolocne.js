import { behyVeci, prevezmi } from '../shared/bezi.js';
import { localDateKey } from '../shared/solar.js';
import { sBeziacimiZasuvkami } from '../shared/zasuvka.js';
import { spolocneBehy } from './data.js';
import { loadBeziCaka, saveBezi, saveBeziCaka } from './storage.js';

function prevezmiZasuvky(store, zasuvky) {
    if (JSON.stringify(zasuvky) !== JSON.stringify(store.get().zasuvky ?? {})) store.setState({ zasuvky });
}

function prevezmiDni(store, behyDni) {
    if (JSON.stringify(behyDni) !== JSON.stringify(store.get().behyDni ?? {})) store.setState({ behyDni });
}

function prevezmiIne(store, ine) {
    if (JSON.stringify(ine) !== JSON.stringify(store.get().ine ?? {})) store.setState({ ine });
}

let poslany = 0;
let prevzaty = 0;

export async function zladBehy(store, zmena) {
    const s = store.get();
    if (s.zdroj?.sposob !== 'huawei-northbound') return;
    const { zdroj } = s;
    const d = localDateKey(new Date(), s.site.timezone);
    const caka = loadBeziCaka().filter((c) => c.d === d);
    if (zmena && !caka.some((c) => c.id === zmena.id && c.d === zmena.d)) caka.push(zmena);
    saveBeziCaka(caka);
    const zmeny = caka.map((c) => ({ ...c, behy: behyVeci(s.bezi ?? [], c.id, c.d) }));
    const cislo = ++poslany;
    const spolocne = await spolocneBehy(zdroj.pecat, d, zmeny);
    const teraz = store.get();
    if (!spolocne || cislo < prevzaty || teraz.zdroj?.sposob !== zdroj.sposob || teraz.zdroj.nazov !== zdroj.nazov) return;
    prevzaty = cislo;
    prevezmiZasuvky(store, spolocne.zasuvky);
    prevezmiDni(store, spolocne.dni);
    prevezmiIne(store, spolocne.ine);
    const lokalne = teraz.bezi ?? [];
    const ostava = loadBeziCaka().filter((c) => {
        const poslana = zmeny.find((z) => z.id === c.id && z.d === c.d);
        return !poslana || JSON.stringify(poslana.behy) !== JSON.stringify(behyVeci(lokalne, c.id, c.d));
    });
    saveBeziCaka(ostava);
    const bezi = sBeziacimiZasuvkami(prevezmi(lokalne, spolocne.bezi, ostava, d), spolocne.zasuvky, d, s.site.timezone);
    if (JSON.stringify(bezi) === JSON.stringify(lokalne)) return;
    saveBezi(bezi, d);
    store.setState({ bezi });
}
