export class VyrobcaChyba extends Error {
    constructor(vyrobca, kod, zamietol = true) {
        super(`${vyrobca} ${kod}`);
        this.kod = String(kod);
        this.zamietol = zamietol;
    }
}
