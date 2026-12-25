// Every folder here with a meta.js and an index.js is a scene of its own and gets an entry in the menu.
const metas = import.meta.glob('./*/meta.js', { eager: true, import: 'default' });
const makers = import.meta.glob('./*/index.js', { import: 'default' });

export const FLAT = Object.entries(metas).map(([path, meta]) => ({ ...meta, load: makers[path.replace('meta.js', 'index.js')] })).sort((a, b) => a.order - b.order);
