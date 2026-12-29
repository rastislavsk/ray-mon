export function createStore(initial) {
    let state = initial;
    const listeners = [];
    return {
        get: () => state,
        setState(patch) {
            const keys =  (Object.keys(patch));
            if (!keys.some((k) => patch[k] !== state[k])) return;
            const prev = state;
            state = { ...state, ...patch };
            for (const fn of [...listeners]) {
                try {
                    fn(state, prev);
                } catch (err) {
                    queueMicrotask(() => {
                        throw err;
                    });
                }
            }
        },
        subscribe(fn) {
            listeners.push(fn);
            return () => {
                const i = listeners.indexOf(fn);
                if (i >= 0) listeners.splice(i, 1);
            };
        },
    };
}
