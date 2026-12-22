// Which repo paths ship in the Nuxt layer an app extends (pure: paths in, answer out — no fs, no git).
// A change under one of these can break `nuxt typecheck` in a consumer app without breaking it in playground/:
// playground/ resolves the layer's own node_modules, a scaffolded app has its own copy of vue & co (t2546, t3426).
const LAYER_DIRS = ['app/', 'server/', 'shared/', 'modules/', 'public/', 'packages/web-shared/src/']
// package-lock.json: the app extends the layer by path, so the layer's imports resolve from the layer's node_modules,
// which the lockfile shapes — a lock-only dep bump can split vue types just like a component edit.
const LAYER_FILES = ['nuxt.config.ts', 'package.json', 'package-lock.json', 'layer.mjs', 'layer.d.mts']

/** @param {string} path repo-root-relative, forward slashes */
export function isLayerPath(path) {
  return LAYER_FILES.includes(path) || LAYER_DIRS.some((dir) => path.startsWith(dir))
}

/** @param {string[]} paths @returns {string[]} the layer paths among them, sorted, deduped */
export function layerChanges(paths) {
  return [...new Set(paths.filter(isLayerPath))].sort()
}
