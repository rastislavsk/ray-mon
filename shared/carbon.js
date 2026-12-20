import { CARBON, installedKw } from './config.js';

export const solarG = () => (CARBON.debtKgPerKwp * 1000) / (CARBON.yieldKwhPerKwp * CARBON.lifeYears);

export const co2SavedKg = (kwh) => (kwh * (CARBON.gridG - solarG())) / 1000;

export const panelDebtKg = (plant) => CARBON.debtKgPerKwp * installedKw(plant);

export function carbonPayback(cumulativeKwh, plant) {
    const debt = panelDebtKg(plant);
    if (cumulativeKwh === null || debt <= 0) return null;
    return (cumulativeKwh * CARBON.gridG) / 1000 / debt;
}

export function carbonFacts(kwh, cumulativeKwh, plant) {
    const payback = carbonPayback(cumulativeKwh, plant);
    const { gridG, gridSource, pvSource, lifeYears } = CARBON;
    return {
        co2Kg: co2SavedKg(kwh),
        payback,
        debtT: payback === null ? null : panelDebtKg(plant) / 1000,
        carbon: { gridG, gridSource, pvG: Math.round(solarG()), pvSource, lifeYears },
    };
}
