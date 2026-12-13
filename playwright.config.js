import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
    testDir: 'test/e2e',
    fullyParallel: true,
    // Dva prehliadače naraz, ako v CI (Playwright berie polovicu jadier, runner GitHubu má 4).
    // Na notebooku s 8 vláknami ich bolo 4: štart appky (vyše 140 súborov) trval aj 10 s a testy
    // padali na limite, nie na chybe. obloha.spec.js so 4 workermi 5,8 min a 6 zlyhaní,
    // s 2 workermi 4,1 min bez zlyhania (13. 12. 2026).
    workers: 2,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
    use: {
        baseURL: 'http://127.0.0.1:8080',
        locale: 'sk-SK',
        timezoneId: 'Europe/Bratislava',
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        trace: 'retain-on-failure',
    },
    webServer: {
        command: 'npx http-server -p 8080 -c-1 -s .',
        url: 'http://127.0.0.1:8080/index.html',
        reuseExistingServer: !process.env.CI,
    },
});
