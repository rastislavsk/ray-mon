import { programDraw } from './mozem-jadro.js';
import { chosen } from './plan-dna.js';
import { bojlerNaKarte, bojlerRiadeny } from './teraz-bojler.js';
import { domSKlimou, klimaKw, potrebaBojlera, teplotaDna } from './ucenie.js';

const suma = (a) => a.reduce((x, y) => x + y, 0);

export const maBojler = (input, devices) => devices.includes('bojler') || (!!input.bojler && bojlerRiadeny(input.bojler, input.now));

export const spotrebicePlanu = (doma, bojler, now) =>
    bojlerNaKarte(bojler ?? null, now, doma) ? doma.filter((d) => d !== 'bojler') : doma;

export const energiaProgramu = ({ item, device }) => suma(programDraw(item, device.powerKw).map((x) => x.kw)) / 60;

export function spotrebaDna(input, day, devices) {
    const days = input.forecast?.days;
    const klima = suma(klimaKw(input.ucenie, days, day.date));
    const domSKlimouKwh = suma(domSKlimou(input.ucenie, days, day.date));
    const bojler = maBojler(input, devices) ? potrebaBojlera(input.ucenie, teplotaDna(day)) / 1000 : 0;
    const spotrebice = suma(
        chosen(devices)
            .filter(({ item }) => item.id !== 'bojler')
            .map(energiaProgramu),
    );
    return { dom: domSKlimouKwh - klima, klima, bojler, spotrebice, spolu: domSKlimouKwh + bojler + spotrebice };
}
