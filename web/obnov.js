export async function obnovSubory() {
    const own = performance
        .getEntriesByType('resource')
        .map((entry) => new URL(entry.name))
        .filter((url) => url.origin === location.origin && url.pathname.endsWith('.js'));
    await Promise.all([new URL('./', location.href), ...own].map((url) => fetch(url, { cache: 'reload' })));
    location.reload();
}
