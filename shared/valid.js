export const isObj = (v) => !!v && typeof v === 'object';

export const objs = (v) => (Array.isArray(v) ? v.filter(isObj) : []);

export const textOf = (v) => (typeof v === 'string' ? v : '');

export const inRange = (v, r) => Number.isFinite(v) && v >= r.min && v <= r.max;

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
