// The five CLI commands. Each returns { exit, result } — bin/scaffold.mjs prints it (JSON or text).
import { existsSync, lstatSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, posix, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { compose, composeFromManifest } from './compose.mjs'
import { EXIT, existsError, incompatible, usageError } from './errors.mjs'
import { bareHash, inside, isEmptyOrMissing, pathExists, readJson, sha256, symlinkUnder, toJson, writeFileUnder } from './fsutil.mjs'
import { GENERATOR_TYPES, LAYER_PACKAGE, LAYER_REPO, isBehind, refOfSpec } from './kit.mjs'
import { reservedName } from './names.mjs'
import { kitSource } from './source.mjs'
import { compareVersions, upgradeNotes } from './upgrading.mjs'

const MANIFEST = '.scaffold.json'
const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/
const PAGE_PATH = /^[a-z][a-z0-9]*(-[a-z0-9]+)*(\/([a-z][a-z0-9]*(-[a-z0-9]+)*|\[[a-z][A-Za-z0-9]*\]))*$/

function readManifest(dir) {
  const file = join(dir, MANIFEST)
  if (!existsSync(file)) throw usageError(`${dir} is not a scaffolded project (no ${MANIFEST})`, 'not_scaffolded')
  try {
    return readJson(file)
  } catch (e) {
    throw usageError(`${file} is not valid JSON: ${e.message}`, 'bad_manifest')
  }
}

// A project generated (or updated) by a NEWER kit: this kit's older files say nothing about it. Everything that compares
// with or writes from the kit stops here — never a downgrade, never "outdated" for a file that is ahead.
function refuseNewerProject(kit, manifest, dir, command, why) {
  if (!/^\d+\.\d+\.\d+$/.test(manifest.kit ?? '') || compareVersions(manifest.kit, kit.version) <= 0) return
  throw incompatible('kit_older', `${command}: ${dir} is at kit ${manifest.kit}, this kit is ${kit.version} — ${why}. Run it with kit ${manifest.kit} or newer.`)
}

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const LAYER_TAG = new RegExp(`${escapeRe(LAYER_REPO)}#v\\d+\\.\\d+\\.\\d+`, 'g')

// The layer tag(s) the UI's nuxt.config.ts extends, oldest first; null when the file or a tag ref is not there
// (a local path, an env variable) — then only the manifest can say.
function layerRefInConfig(file) {
  if (!existsSync(file)) return null
  const refs = [...new Set(readFileSync(file, 'utf8').match(LAYER_TAG) ?? [])]
  if (!refs.length) return null
  return refs.sort((a, b) => (isBehind(a, b) ? -1 : isBehind(b, a) ? 1 : 0))[0]
}

// The layer release the UI's package.json installs (`github:…#v1.2.3`), or null — the installed form (t3800).
function layerRefInPackage(file) {
  if (!existsSync(file)) return null
  const pkg = JSON.parse(readFileSync(file, 'utf8'))
  return refOfSpec(pkg.devDependencies?.[LAYER_PACKAGE] ?? pkg.dependencies?.[LAYER_PACKAGE])
}

// package.json with the layer's own spec moved from one release tag to another. Edited as text to keep the app's
// formatting; only the LAYER_PACKAGE entry — another dependency may pin the same version number.
const LAYER_SPEC = new RegExp(`"${escapeRe(LAYER_PACKAGE)}"\\s*:\\s*"[^"]*"`, 'g')
const bumpLayerSpec = (text, from, to) => text.replace(LAYER_SPEC, (entry) => entry.split(from).join(to))

export function cmdNew(kit, opts) {
  if (!opts.dir) throw usageError('--dir <target> is required')
  const dir = resolve(opts.dir)
  const plan = compose(kit, opts)
  if (!isEmptyOrMissing(dir)) throw existsError(`target dir ${dir} exists and is not empty`)
  if (!opts.dryRun) {
    for (const f of plan.files) writeFileUnder(dir, f.path, f.content)
    for (const s of plan.symlinks) symlinkUnder(dir, s.path, s.target)
  }
  return {
    exit: EXIT.OK,
    result: {
      ok: true,
      ...(opts.dryRun ? { dryRun: true } : {}),
      dir,
      name: plan.name,
      // What the project calls itself — the wrapper registers these, so a registry never shows the bare name as a title.
      title: plan.manifest.answers.title,
      description: plan.manifest.answers.description,
      kind: plan.kind,
      modules: plan.modules,
      db: plan.db,
      deploy: plan.deploy,
      // true = the example resource `items` is part of the project (the api module without --no-sample)
      sample: plan.sample,
      // 'th' | 'en' — the one language of the UI (generated pages + the layer's labels); null without a UI
      lang: plan.lang,
      kitVersion: plan.kitVersion,
      files: [...plan.files.map((f) => f.path), ...plan.symlinks.map((s) => s.path)],
      locked: Object.keys(plan.locked),
      services: plan.services,
      env: plan.env,
      backup: plan.backup,
      next: plan.next,
    },
  }
}

// The deepest existing parent of `path` is a real directory inside the project (not a file, not a link that dangles or leaves).
function canHoldFiles(dir, path) {
  let parent = dirname(inside(dir, path))
  while (!pathExists(parent)) parent = dirname(parent)
  try {
    const root = realpathSync(dir)
    const real = realpathSync(parent)
    return statSync(real).isDirectory() && (real === root || real.startsWith(root + sep))
  } catch {
    return false
  }
}

// Is something of the app's already at a path the kit newly locks? The kit's own content is not in the way (a file taken
// from `update --show`, an update that stopped half way). A symlink or a directory always is, and so is a parent the file
// cannot be created in.
function takenByApp(dir, path, lockedHash) {
  const abs = inside(dir, path)
  if (!pathExists(abs)) return !canHoldFiles(dir, path)
  return !lstatSync(abs).isFile() || sha256(readFileSync(abs)) !== bareHash(lockedHash)
}

// Locked-file and layer-tag drift of a project against the current kit. Read-only.
function diff(kit, dir) {
  const manifest = readManifest(dir)
  const plan = composeFromManifest(kit, manifest)
  const recorded = manifest.locked ?? {}
  const drift = []
  for (const path of [...new Set([...Object.keys(recorded), ...Object.keys(plan.locked)])].sort()) {
    if (!(path in plan.locked)) { drift.push({ path, reason: 'removed-from-kit' }); continue }
    const abs = inside(dir, path)
    if (!(path in recorded)) { drift.push({ path, reason: 'new-in-kit', ...(takenByApp(dir, path, plan.locked[path]) ? { taken: true } : {}) }); continue }
    if (!existsSync(abs)) drift.push({ path, reason: 'missing', ...(canHoldFiles(dir, path) ? {} : { taken: true }) })
    else if (!statSync(abs).isFile()) drift.push({ path, reason: 'modified', taken: true }) // a directory: nothing to hash, nothing update can write over
    // bareHash: a manifest written before the `sha256:` prefix holds bare hex — the same file is not drift.
    else if (sha256(readFileSync(abs)) !== bareHash(recorded[path])) drift.push({ path, reason: 'modified' })
    else if (bareHash(recorded[path]) !== bareHash(plan.locked[path])) drift.push({ path, reason: 'outdated' })
  }
  const ui = plan.parts.find((p) => p.type === 'ui')
  let layer = null
  let fromConfig = false
  if (ui) {
    // The ref the build really uses is the one in nuxt.config.ts — .scaffold.json only remembers what was generated.
    // A hand-edited older tag must read as drift, so the config wins whenever it names a tag of the layer.
    // A `github:` tag still in the config is what the build extends (a half-migrated app); otherwise the tarball the UI
    // package.json pins (installed layer).
    const configRef = layerRefInConfig(join(dir, ui.dir, 'nuxt.config.ts'))
    const inPackage = configRef ? null : layerRefInPackage(join(dir, ui.dir, 'package.json'))
    const inConfig = configRef ?? inPackage
    const current = inConfig ?? manifest.layerRef ?? null
    layer = { current, latest: kit.layerRef, behind: isBehind(current, kit.layerRef), ...(inPackage ? { installed: true } : {}) }
    fromConfig = inConfig !== null
  }
  // Differences that come from the KIT side (it ships another version of a file, a new one, one less) are project
  // drift only when a release caused them. With a kit that has unreleased work on top of the very version the project
  // was generated from, they say nothing about the project: they are reported apart, and are not drift.
  const source = kitSource(kit)
  const unreleased = []
  if (source.unreleased && (manifest.kit ?? null) === kit.version) {
    for (let i = drift.length - 1; i >= 0; i--) {
      if (['outdated', 'new-in-kit', 'removed-from-kit'].includes(drift[i].reason)) unreleased.unshift(...drift.splice(i, 1))
    }
  }
  return { manifest, plan, drift, unreleased, layer, fromConfig, source, warnings: [...plan.warnings] }
}

// `kit` of check / update: the version(s), the commit of the kit directory (null when it is not a git checkout),
// whether that kit has work no release has, and — when it does — a sentence saying what and where to read it instead.
// Not in `warnings[]`: those are about the project (its stored answers); this is about the kit that was used.
const kitInfo = (kit, source, extra) => ({
  ...extra,
  commit: source.commit,
  unreleased: source.unreleased,
  ...(source.unreleased
    ? { note: `the kit at ${kit.root} has unreleased changes (${source.why}; commit ${source.commit?.slice(0, 7) ?? 'unknown'}) — read the kit from the release tag ${source.tag} to compare a project with a release` }
    : {}),
})

export function cmdCheck(kit, opts) {
  const dir = resolve(opts.dir ?? '.')
  refuseNewerProject(kit, readManifest(dir), dir, 'check', 'an older kit cannot tell whether a newer project is clean')
  const { manifest, drift, unreleased, layer, source, warnings } = diff(kit, dir)
  const clean = drift.length === 0 && !layer?.behind
  // `kit-unreleased`: the project itself is clean — what differs is work in the kit that no release has yet.
  const state = !clean ? 'drift' : unreleased.length ? 'kit-unreleased' : 'clean'
  return {
    exit: clean ? EXIT.OK : EXIT.DRIFT,
    result: { ok: true, dir, clean, state, kit: kitInfo(kit, source, { project: manifest.kit ?? null, current: kit.version }), layer, drift, unreleased, warnings },
  }
}

// `update --show <path>`: the file as THIS kit generates it for THIS project (its kind, modules, answers) — read-only.
// It is how an owner sees the current form of an app-owned file that `update` never rewrites: diff it against the
// project's own (`scaffold update --show api/src/app.ts | diff - api/src/app.ts`) and take over what UPGRADING.md names.
// Files that `add` generated later (resources, pages, jobs) are not part of it.
function showFile(kit, dir, path) {
  const manifest = readManifest(dir)
  const plan = composeFromManifest(kit, manifest)
  const wanted = posix.normalize(String(path).replaceAll('\\', '/')).replace(/^\.\//, '')
  const file = plan.files.find((f) => f.path === wanted)
  if (!file) {
    const near = plan.files.map((f) => f.path).filter((p) => posix.dirname(p) === posix.dirname(wanted) || posix.basename(p) === posix.basename(wanted)).slice(0, 12)
    throw usageError(`update --show: "${path}" is not a file this kit generates for this project${near.length ? ` — did you mean: ${near.join(', ')}` : ''}`, 'unknown_file')
  }
  const source = kitSource(kit)
  return { exit: EXIT.OK, result: { ok: true, dir, path: wanted, owner: wanted in plan.locked ? 'kit' : 'app', kit: kitInfo(kit, source, { project: manifest.kit ?? null, current: kit.version }), content: file.content } }
}

// Re-copy locked files from the current kit and bump the layer tag. App-owned files are never touched (one at
// a path the kit newly locks stops the update), nothing is deleted.
export function cmdUpdate(kit, opts) {
  const dir = resolve(opts.dir ?? '.')
  // Never downgrade: a project generated (or updated) by a NEWER kit would get this kit's older locked files — fixes
  // silently undone — and still report ok. Refused before anything is read or written.
  refuseNewerProject(kit, readManifest(dir), dir, 'update', 'an older kit never updates a newer project (it would downgrade its locked files)')
  if (opts.show !== undefined) return showFile(kit, dir, opts.show)
  const { manifest, plan, drift, unreleased, layer, fromConfig, source, warnings } = diff(kit, dir)
  // A path the manifest does not list is the app's, also when this kit wants to lock it. Refused as a whole, before the
  // first write: without that one file the other locked files of this kit may not work.
  const taken = [...drift, ...unreleased].filter((d) => d.taken).map((d) => d.path).sort()
  if (taken.length) {
    throw existsError(`update: kit ${kit.version} locks ${taken.length} path(s) where ${dir} has something of its own (the path itself or a parent folder of it): ${taken.join(', ')} — nothing was written. Compare each with the kit's file (\`scaffold update --show <path>\`), move or rename yours (and what imports it), or delete it to take the kit's, then run update again.`, 'locked_path_taken')
  }
  // Locked files are the kit's, so an edit in one is replaced — but it may exist nowhere else (not committed): say which.
  const overwritten = drift.filter((d) => d.reason === 'modified' && takenByApp(dir, d.path, plan.locked[d.path])).map((d) => d.path)
  if (overwritten.length) warnings.push(`local edits in ${overwritten.length} locked file(s) were overwritten with the kit's version: ${overwritten.join(', ')} — if you need them, take them from git and move them to a file the app owns`)
  const updated = []
  const orphaned = []
  // update brings the project to THIS kit, released or not (the warning says which) — both lists are applied.
  for (const { path, reason } of [...drift, ...unreleased].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    if (reason === 'removed-from-kit') { orphaned.push(path); continue }
    writeFileUnder(dir, path, plan.files.find((f) => f.path === path).content)
    updated.push(path)
  }
  let layerChange = null
  if (layer?.behind) {
    const ui = plan.parts.find((p) => p.type === 'ui')
    const config = join(dir, ui.dir, 'nuxt.config.ts')
    const text = existsSync(config) ? readFileSync(config, 'utf8') : null
    const pkgFile = join(dir, ui.dir, 'package.json')
    const tag = (ref) => `/v${ref.slice(LAYER_REPO.length + 2)}.tar.gz`
    const pkgText = layer.installed ? readFileSync(pkgFile, 'utf8') : null
    const bumped = pkgText && bumpLayerSpec(pkgText, tag(layer.current), tag(layer.latest))
    if (bumped !== pkgText) {
      writeFileSync(pkgFile, bumped)
      layerChange = { from: layer.current, to: layer.latest, file: posix.join(ui.dir, 'package.json') }
      warnings.push(`layer tag bumped in ${posix.join(ui.dir, 'package.json')} — run npm install in ${ui.dir || '.'} before the next build (nuxtBase() refuses a stale install)`)
    } else if (layer.installed) {
      warnings.push(`layer tag ${layer.current} not found in ${posix.join(ui.dir, 'package.json')} — bump the ${LAYER_PACKAGE} devDependency to ${layer.latest} by hand`)
    } else if (layer.current && text?.includes(layer.current)) {
      writeFileSync(config, text.split(layer.current).join(layer.latest))
      layerChange = { from: layer.current, to: layer.latest, file: posix.join(ui.dir, 'nuxt.config.ts') }
    } else {
      warnings.push(`layer tag ${layer.current} not found in ${posix.join(ui.dir, 'nuxt.config.ts')} — bump the extends entry to ${layer.latest} by hand`)
    }
  }
  const next = { ...manifest, kit: kit.version, locked: plan.locked }
  // Keep the manifest equal to what nuxt.config.ts really extends (a hand-edited tag is recorded, not papered over).
  if (layerChange) next.layerRef = layer.latest
  else if (fromConfig && !layer.behind) next.layerRef = layer.current
  const text = toJson(next)
  if (text !== readFileSync(join(dir, MANIFEST), 'utf8')) writeFileSync(join(dir, MANIFEST), text)
  // What update cannot do: changes in files the app owns. kit/UPGRADING.md lists them per version step.
  const notes = upgradeNotes(kit, manifest.kit ?? null, source.unreleased)
  return { exit: EXIT.OK, result: { ok: true, dir, kit: kitInfo(kit, source, { from: manifest.kit ?? null, to: kit.version }), updated, overwritten, orphaned, layer: layerChange, notes, warnings } }
}

export function cmdList(kit) {
  const brief = (u) => u.description ?? ''
  return {
    exit: EXIT.OK,
    result: {
      ok: true,
      kitVersion: kit.version,
      layerRef: kit.layerRef,
      kinds: [...kit.kinds.values()].map((k) => ({ name: k.name, description: brief(k), parts: k.parts.map((p) => ({ type: p.type, dir: p.dir ?? '' })) })),
      modules: [...kit.modules.values()].map((m) => ({
        name: m.name,
        status: m.status,
        implicit: m.name === 'base',
        kinds: m.kinds,
        requires: (m.requires ?? []).map((r) => (typeof r === 'string' ? r : r.name)),
        generators: Object.keys(m.generators ?? {}),
        description: brief(m),
      })),
      deploy: [...kit.presets.values()].map((p) => ({ name: p.name, kinds: p.kinds, description: brief(p) })),
      generators: GENERATOR_TYPES,
    },
  }
}

// `add <type> <name>`: dispatch to the generator a kind or an installed module contributes for <type>.
// Unit descriptor: "generators": { "<type>": { "module": "generators/<type>.mjs", "part": "ui" | "api" | "project" } }.
// The module default-exports ({ name, type, dir, part, manifest, project }) => { files: [{ path, content }], next? }
// with paths relative to the part's directory. Existing files are never overwritten.
export async function cmdAdd(kit, opts) {
  const { type, name } = opts
  if (!GENERATOR_TYPES.includes(type)) throw usageError(`add: unknown type "${type ?? ''}" (${GENERATOR_TYPES.join('|')})`)
  // A page is a route: nested (`reports/monthly`) and dynamic (`reports/[id]`) paths are names too. Everything else
  // is one kebab-case word.
  const isPage = type === 'page'
  if (!name || !(isPage ? PAGE_PATH : NAME).test(name)) {
    throw usageError(`add ${type}: invalid name "${name ?? ''}" — ${isPage ? 'lowercase kebab-case segments separated by "/", a dynamic segment as [param] (reports, reports/monthly, reports/[id]); the first segment is never dynamic' : 'lowercase kebab-case'}`)
  }
  // Two dynamic segments with one name (`x/[id]/[id]`): the router keeps one value, the page reads the wrong record.
  const params = name.match(/\[[^\]]+\]/g) ?? []
  const repeated = params.find((param, i) => params.indexOf(param) !== i)
  if (repeated) throw usageError(`add ${type}: "${name}" names the route parameter ${repeated} twice — give each dynamic segment its own name (e.g. ${name.replace(repeated, '[parentId]')})`, 'duplicate_param')
  // --og is the opt-in of `add resource` for the link preview of its detail page (record names become visible to
  // anyone who reaches the UI with a crawler user agent) — it means nothing for another type.
  if (opts.og && type !== 'resource') throw usageError(`add ${type}: --og only applies to \`add resource\``)
  const reserved = (isPage ? name.split('/').filter((segment) => !segment.startsWith('[')) : [name]).map(reservedName).find(Boolean)
  if (reserved) throw usageError(`add ${type}: "${name}" cannot be used as a name — ${reserved}. Pick a more specific one (e.g. ${name}-${type === 'job' ? 'job' : type === 'page' ? 'page' : 'records'}).`, 'reserved_name')
  const dir = resolve(opts.dir ?? '.')
  const manifest = readManifest(dir)
  refuseNewerProject(kit, manifest, dir, `add ${type}`, "an older kit's generator does not fit the project's newer locked files")
  const plan = composeFromManifest(kit, manifest)

  const units = []
  for (const part of plan.parts) if (part.kind !== plan.kind) units.push(kit.kinds.get(part.kind))
  units.push(kit.kinds.get(plan.kind), ...plan.modules.map((m) => kit.modules.get(m)))
  let found = null
  for (const unit of units) if (unit.generators?.[type]) found = { unit, spec: unit.generators[type] } // later unit wins
  if (!found) throw incompatible('no_generator', `no "${type}" generator in this project (kind ${plan.kind}, modules ${plan.modules.join(', ')})`)

  const partType = found.spec.part ?? 'project'
  const part = partType === 'project' ? { type: 'project', dir: '' } : plan.parts.find((p) => p.type === partType)
  if (!part) throw incompatible('no_generator', `the "${type}" generator needs a "${partType}" part, which kind ${plan.kind} does not have`)

  const mod = await import(pathToFileURL(join(found.unit.dir, found.spec.module)).href)
  // A file or a patch may name another part (`part: 'ui' | 'api' | 'project'`): a resource is an API thing with an
  // optional page in the UI. A part the project does not have is skipped — the generator need not know the kind.
  const dirOf = (partName) => {
    if (partName === undefined) return part.dir
    if (partName === 'project') return ''
    return plan.parts.find((p) => p.type === partName)?.dir
  }
  const parts = Object.fromEntries(plan.parts.map((p) => [p.type, { type: p.type, dir: p.dir, abs: join(dir, p.dir) }]))
  const out = await mod.default({ name, type, dir: join(dir, part.dir), part, parts, manifest, project: dir, options: { og: !!opts.og } })
  const located = (list, what) => (list ?? []).flatMap((entry) => {
    const base = dirOf(entry.part)
    if (base === undefined) return []
    if (typeof entry.path !== 'string' || !entry.path) throw new Error(`generator ${found.unit.name}/${type}: a ${what} without a path`)
    return [{ ...entry, path: posix.join(base, entry.path) }]
  })
  const files = located(out.files, 'file')
  const patches = located(out.patches, 'patch')
  for (const f of files) if (pathExists(inside(dir, f.path))) throw existsError(`add ${type} ${name}: ${f.path} already exists`, 'exists')

  // Patches insert lines into app-owned files at an anchor comment (`// kit:anchor <name>`) the scaffold left there.
  // Everything is computed first: a missing anchor stops the command before a single byte is written.
  const patched = new Map()
  const skipped = []
  for (const p of patches) {
    const abs = inside(dir, p.path)
    // An `optional` patch is a convenience in a file an older project may not have in that shape: without the file
    // or the anchor it is left out (and reported in `skipped`) instead of stopping the whole command.
    if (p.optional && (!existsSync(abs) || !(patched.get(p.path) ?? readFileSync(abs, 'utf8')).split('\n').some((line) => new RegExp(`(//|#|<!--)\\s*kit:anchor ${escapeRe(p.anchor)}(\\s|$)`).test(line)))) {
      skipped.push({ path: p.path, anchor: p.anchor, insert: p.insert })
      continue
    }
    if (!patched.has(p.path)) {
      if (!existsSync(abs)) throw usageError(`add ${type} ${name}: ${p.path} is missing — it is where the ${p.anchor} anchor lives`, 'anchor_missing')
      patched.set(p.path, readFileSync(abs, 'utf8'))
    }
    const lines = patched.get(p.path).split('\n')
    const at = lines.findIndex((line) => new RegExp(`(//|#|<!--)\\s*kit:anchor ${escapeRe(p.anchor)}(\\s|$)`).test(line))
    if (at === -1) {
      throw usageError(`add ${type} ${name}: no \`kit:anchor ${p.anchor}\` comment in ${p.path} — restore the anchor, or add this by hand above where it was:\n${p.insert}`, 'anchor_missing')
    }
    const indent = /^\s*/.exec(lines[at])[0]
    const insert = p.insert.replace(/\n$/, '').split('\n').map((line) => (line ? indent + line : line))
    if (insert.every((line) => lines.includes(line))) continue // already there: adding twice changes nothing
    lines.splice(at, 0, ...insert)
    patched.set(p.path, lines.join('\n'))
  }

  // Tier map maintenance (GATE.md tiers): a generator that emits an e2e spec also names the source that pulls it,
  // so tiers-check (first stage of the generated gate) stays green as the project grows. Entries are part-relative
  // (default: the generator's own part); the pipeline prefixes the part dir — tiers.json paths are repo-root-relative
  // — and records them in that part's tests/tiers.json. A project without one (pre-tier kit) gets a note, not a file.
  // Read and validated HERE, before any byte is written: a broken tiers.json must stop the command with the project
  // untouched — after a partial write, the told re-run would die on "<file> already exists" (fresh-review r1 #3).
  const tiersFiles = []
  const tierNotes = []
  const tiersWrites = []
  for (const t of out.tiers ?? []) {
    const base = dirOf(t.part)
    if (base === undefined) continue // this project has no such part — like a ui-only file in an api project
    const tiersPath = posix.join(base, 'tests/tiers.json')
    const abs = inside(dir, tiersPath)
    if (!existsSync(abs)) { tierNotes.push(`${tiersPath || 'tests/tiers.json'}: not found — record "${t.key}" -> ${t.specs.join(', ')} in your tier map by hand (pre-tier project)`); continue }
    let tiers = null
    try { tiers = JSON.parse(readFileSync(abs, 'utf8')) } catch (e) { throw usageError(`add ${type} ${name}: ${tiersPath} is not valid JSON (${e.message}) — fix it by hand, then re-run`, 'tiers_json') }
    if (!tiers || typeof tiers !== 'object' || Array.isArray(tiers) || !tiers.map || typeof tiers.map !== 'object' || Array.isArray(tiers.map)) {
      throw usageError(`add ${type} ${name}: ${tiersPath} has no "map" object — fix it by hand, then re-run`, 'tiers_json')
    }
    tiers.map[posix.join(base, t.key)] = t.specs.map((spec) => posix.join(base, spec))
    tiersWrites.push([tiersPath, `${JSON.stringify(tiers, null, 2)}\n`])
    if (!tiersFiles.includes(tiersPath)) tiersFiles.push(tiersPath)
  }

  for (const f of files) writeFileUnder(dir, f.path, f.content)
  for (const [path, content] of patched) writeFileUnder(dir, path, content)
  for (const [path, content] of tiersWrites) writeFileUnder(dir, path, content)

  return {
    exit: EXIT.OK,
    result: {
      ok: true, dir, type, name, generator: found.unit.name, files: files.map((f) => f.path), patched: [...patched.keys()],
      ...(tiersFiles.length ? { tiers: tiersFiles } : {}),
      next: [
        // Not refused: most generators still fit, and an update can be more than the owner wants right now.
        ...(compareVersions(manifest.kit, kit.version) < 0 ? [`this project is at kit ${manifest.kit ?? 'unknown'}, the generated code is written for kit ${kit.version} — run \`scaffold update\` before the gate, or it may use locked files the project does not have yet`] : []),
        ...(out.next ?? []), ...skipped.map((s) => `${s.path}: no \`kit:anchor ${s.anchor}\` there — if you want it, add by hand: ${s.insert.trim()}`),
        ...tierNotes,
      ],
    },
  }
}
