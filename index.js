/**
 * BrainyAIClaw — Host half.
 *
 * Keeps one DSH pi-ai provider route (`bac`, shown as **BAC**) aligned with the
 * BrainyAIClaw installation on this machine:
 *
 * - the bearer token comes from BrainyAIClaw's `clawcommon.config.json`;
 * - the endpoint, deployment headers and model catalog come from BrainyAIClaw's
 *   `openclaw/state/openclaw.json`, translated from its loopback proxy address
 *   to the public gateway (so DSH works while BrainyAIClaw is not running);
 * - the model list, per-model overrides and reasoning levels the user edits on
 *   the **BAC 模型设置** page are merged into that catalog;
 * - the result is written into the `llm-pi-ai` settings section, so the Models
 *   page shows the BAC provider and the composer lists its models.
 *
 * The same page can probe one model on demand: a text call, a red-square image
 * call and one call per reasoning level, all straight against BrainyAIClaw's
 * gateway. Results land back in this plugin's Config, so the page can show them
 * and adopt the levels the endpoint actually served.
 *
 * Everything is re-synced at profile start, on every BAC settings change and on
 * a timer, so a token or catalog refresh in BrainyAIClaw reaches DSH without a
 * restart. No secret is ever written to the profile patch: the token lives in
 * the credential store and the profile names only `BRAINYAICLAW_API_KEY`.
 */

import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** Route id under `llm-pi-ai`. Stable: settings paths and the page address it. */
export const PROVIDER_ID = 'bac'
/** Provider title shown in the model picker and the Models page. */
export const PROVIDER_NAME = 'BAC'
/** Credential reference the route resolves its bearer token through. */
export const CREDENTIAL_REF = 'BRAINYAICLAW_API_KEY'
/** OpenAI-compatible chat endpoint BrainyAIClaw's proxy forwards to. */
const FALLBACK_UPSTREAM = 'https://gpt.sinohealth.com/v2/openai'
const DEFAULT_INTERVAL_MS = 60_000
const MIN_INTERVAL_MS = 5_000
/** The settings namespace of the pi-ai adapter row that owns the providers dict. */
const PI_AI_NS = 'llm-pi-ai'
/** This plugin's own settings namespace (entry id in the profile). */
const OWN_NS = 'brainyaiclaw'

/** Levels the page offers and the test probes drive. */
const LEVELS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max']
/** Levels declared for a model when neither the catalog nor the user says otherwise. */
const DEFAULT_LEVELS = { low: 'low', medium: 'medium', high: 'high' }
/** 16×16 solid red PNG: the image probe asks which colour fills it. */
const TEST_IMAGE = 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAI0lEQVR4nGM8oaHBQApgIkk1w6gG4gATkergYFQDMYDkUAIAjC0BOK9+IZgAAAAASUVORK5CYII='

/** Load the runtime's own schemastery so the Config schema matches the running DSH. */
function loadSchemastery() {
  const anchors = []
  const push = (value) => {
    if (typeof value === 'string' && value.trim() !== '') anchors.push(value)
  }
  push(process.env.DSH_INSTALL_DIR)
  push(process.argv[1])
  push(process.env.DSH_PROFILE_DIR)
  const exeDir = dirname(process.execPath ?? '')
  if (exeDir !== '') {
    push(join(exeDir, 'resources', 'app.asar', 'dsh', 'package.json'))
    push(join(exeDir, '..', 'Resources', 'app.asar', 'dsh', 'package.json'))
  }
  push(process.cwd())
  for (const anchor of [...new Set(anchors)]) {
    try {
      const filename = /\.(?:[cm]?js|json)$/u.test(anchor) ? anchor : join(anchor, 'package.json')
      const req = createRequire(filename)
      const mod = req('@deepseek-ai/schemastery')
      const z = mod?.default ?? mod
      if (z !== undefined && typeof z.object === 'function') return z
    } catch {
      // Try the next anchor.
    }
  }
  return undefined
}

const z = loadSchemastery()
if (z === undefined) {
  console.warn('[brainyaiclaw] @deepseek-ai/schemastery is unreachable; the BAC settings page cannot store preferences')
}

const modelPreference = z === undefined
  ? undefined
  : z.object({
    id: z.string().required(),
    name: z.string(),
    enabled: z.boolean().default(true),
    input: z.array(z.union(['text', 'image'])),
    levels: z.dict(z.string()),
    reasoning: z.boolean(),
  })

const probeRequest = z === undefined
  ? undefined
  : z.object({ id: z.number().default(0), model: z.string().default('') })

const probeResult = z === undefined
  ? undefined
  : z.object({
    requestId: z.number().default(0),
    model: z.string().default(''),
    at: z.string().default(''),
    running: z.boolean().default(false),
    textOk: z.boolean().default(false),
    textMs: z.number().default(0),
    imageOk: z.boolean().default(false),
    imageMs: z.number().default(0),
    levels: z.array(z.object({
      level: z.string().default(''),
      ok: z.boolean().default(false),
      ms: z.number().default(0),
    })).default([]),
    suggestedLevels: z.dict(z.string()).default({}),
    /** False when the run was cut short (a plugin reload), so the page offers to retry. */
    complete: z.boolean().default(false),
    // One short diagnostic for the first thing that failed, so the stored
    // result stays small enough to live in the profile patch.
    note: z.string().default(''),
  })

/** Plugin configuration. Model preferences, the probe request and its results are live. */
export const Config = z === undefined
  ? undefined
  : z.object({
    sourcePath: z.string().default(''),
    upstreamBaseURL: z.string().default(''),
    syncIntervalMs: z.number().step(1).min(MIN_INTERVAL_MS).default(DEFAULT_INTERVAL_MS),
    modelPreferences: z.array(modelPreference).default([]).volatile(),
    syncRevision: z.number().default(0).volatile(),
    probeRequest: probeRequest.default({}).volatile(),
    probeResults: z.dict(probeResult).default({}).volatile(),
  })

/** The pi-ai adapter is the only hard dependency; settings/credentials are scoped below. */
export const inject = ['llm']

const note = (message) => { console.log(`[brainyaiclaw] ${message}`) }
const warn = (message, error) => { console.warn(`[brainyaiclaw] ${message}: ${error?.message ?? error}`) }

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function dshHome() {
  const explicit = cleanText(process.env.DSH_HOME)
  return explicit === '' ? join(homedir(), '.dsh') : explicit
}

function healthFile() {
  return join(dshHome(), 'brainyaiclaw-health.json')
}

function cacheFile() {
  return join(dshHome(), 'brainyaiclaw-sync-cache.json')
}

async function readJsonFile(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return undefined
  }
}

async function writeJsonFile(path, value) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

/** Candidate BrainyAIClaw data directories for this OS, most specific first. */
function candidateDataDirs(sourcePath) {
  const dirs = []
  const add = (value) => {
    const text = cleanText(value)
    if (text !== '' && !dirs.includes(text)) dirs.push(text)
  }
  const explicit = cleanText(sourcePath)
  if (explicit !== '') add(explicit)
  if (process.platform === 'win32') {
    const appData = cleanText(process.env.APPDATA) || join(homedir(), 'AppData', 'Roaming')
    add(join(appData, 'BrainyAiClaw'))
    add(join(homedir(), 'AppData', 'Roaming', 'BrainyAiClaw'))
  } else if (process.platform === 'darwin') {
    add(join(homedir(), 'Library', 'Application Support', 'BrainyAiClaw'))
  } else {
    const xdg = cleanText(process.env.XDG_CONFIG_HOME) || join(homedir(), '.config')
    add(join(xdg, 'BrainyAiClaw'))
  }
  return dirs
}

function commonConfigCandidates(dir) {
  const text = cleanText(dir)
  if (text === '') return []
  return text.endsWith('.json')
    ? [text]
    : [join(text, 'clawcommon.config.json'), join(text, 'BrainyAiClaw', 'clawcommon.config.json')]
}

function openClawCandidates(dir) {
  const text = cleanText(dir)
  if (text === '') return []
  const base = text.endsWith('.json') ? dirname(text) : text
  return [join(base, 'openclaw', 'state', 'openclaw.json')]
}

function pickClawProvider(document) {
  if (!isRecord(document)) return undefined
  const providers = document.models?.providers
  if (!isRecord(providers)) return undefined
  if (isRecord(providers.brainyaiclaw)) return providers.brainyaiclaw
  for (const value of Object.values(providers)) {
    if (isRecord(value) && isRecord(value.headers) && value.headers.bizType === 'BrainyAIClaw') return value
  }
  for (const value of Object.values(providers)) {
    if (isRecord(value) && isLocalUrl(value.baseUrl)) return value
  }
  return undefined
}

function isLocalUrl(value) {
  try {
    const host = new URL(String(value)).hostname
    return host === '127.0.0.1' || host === 'localhost' || host === '::1'
  } catch {
    return false
  }
}

function normalizeBaseURL(value) {
  const text = cleanText(value).replace(/\/+$/u, '')
  return text.replace(/\/chat\/completions$/u, '')
}

/** Read the public gateway address from BrainyAIClaw's shipped `.env`. */
async function upstreamFromInstall() {
  const installs = []
  const add = (value) => {
    const text = cleanText(value)
    if (text !== '' && !installs.includes(text)) installs.push(text)
  }
  add(process.env.BRAINYAICLAW_DIR)
  add('C:\\soft\\BAC\\BrainyAiClaw')
  if (process.platform === 'win32') {
    add(join(cleanText(process.env['ProgramFiles']) || 'C:\\Program Files', 'BrainyAiClaw'))
    add(join(cleanText(process.env.LOCALAPPDATA) || '', 'Programs', 'BrainyAiClaw'))
  }
  for (const install of installs) {
    try {
      const env = await readFile(join(install, 'resources', '.env'), 'utf8')
      const match = env.match(/^\s*VITE_INTERNAL_MODEL_BASE_URL\s*=\s*['"]?([^'"\r\n]+)['"]?\s*$/mu)
      if (match !== null) {
        const url = normalizeBaseURL(match[1])
        if (url !== '') return url
      }
    } catch {
      // Not this installation.
    }
  }
  return undefined
}

function stringHeaders(value) {
  if (!isRecord(value)) return {}
  const headers = {}
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string' && item !== '') headers[key] = item
  }
  return headers
}

function timeoutOf(seconds) {
  const ms = Math.round(Number(seconds) * 1000)
  if (!Number.isFinite(ms)) return 600_000
  return Math.min(Math.max(ms, 60_000), 3_600_000)
}

function thinkingLevels(map) {
  if (!isRecord(map)) return undefined
  const levels = {}
  for (const key of ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']) {
    const value = map[key]
    if (typeof value === 'string' && value !== '') levels[key] = value
  }
  return Object.keys(levels).length === 0 ? undefined : levels
}

/** Wire spellings for the levels one model offers; `off` stays absent so it sends nothing. */
function levelsOf(pref, raw) {
  if (isRecord(pref?.levels)) {
    const declared = thinkingLevels(pref.levels)
    if (declared !== undefined) return declared
  }
  if (pref?.reasoning === false) return false
  const inherited = thinkingLevels(raw?.thinkingLevelMap)
  if (inherited !== undefined) return inherited
  return { ...DEFAULT_LEVELS }
}

/**
 * Merge the BrainyAIClaw catalog with the user's saved preferences.
 *
 * BrainyAIClaw itself publishes no reasoning levels for most of its models, but
 * the gateway speaks OpenAI `reasoning_effort`, so every model gets a level set
 * unless the user turned it off or narrowed it on the BAC page.
 */
function buildModels(rawModels, preferences) {
  const prefById = new Map()
  for (const pref of Array.isArray(preferences) ? preferences : []) {
    if (isRecord(pref) && typeof pref.id === 'string' && pref.id !== '') prefById.set(pref.id, pref)
  }
  const models = []
  const seen = new Set()
  for (const raw of Array.isArray(rawModels) ? rawModels : []) {
    if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id === '' || seen.has(raw.id)) continue
    seen.add(raw.id)
    const pref = prefById.get(raw.id)
    if (pref?.enabled === false) continue
    const model = { id: raw.id }
    model.name = cleanText(pref?.name) || cleanText(raw.name) || raw.id
    if (Number.isFinite(raw.contextWindow) && raw.contextWindow > 0) {
      model.contextWindow = Math.trunc(raw.contextWindow)
    }
    if (Number.isFinite(raw.maxTokens) && raw.maxTokens > 0) model.maxTokens = Math.trunc(raw.maxTokens)
    const declared = Array.isArray(pref?.input) && pref.input.length > 0
      ? pref.input
      : Array.isArray(raw.input) && raw.input.length > 0 ? raw.input : ['text']
    const input = declared.filter((item) => item === 'text' || item === 'image')
    model.input = input.length === 0 ? ['text'] : input
    const levels = levelsOf(pref, raw)
    if (levels === false) model.reasoningEfforts = false
    else model.reasoningEfforts = levels
    if (isRecord(raw.compat) && typeof raw.compat.supportsReasoningEffort === 'boolean') {
      model.compat = { supportsReasoningEffort: raw.compat.supportsReasoningEffort }
    }
    models.push(model)
  }
  return models
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/**
 * Merge what the Models page changed into the profile this plugin is about to
 * write.
 *
 * The plugin rewrites `providers.bac` on every pass, so a plain overwrite would
 * silently discard anything the person edited on Settings → Models (a renamed
 * model, a new model they added, a corrected context window) the moment the next
 * sync ran. A three-way diff against the profile this plugin wrote LAST time
 * separates their edits from the plugin's own: only the fields that did not come
 * from the plugin are carried over, and everything the plugin owns (endpoint,
 * key reference, deployment headers, and the catalog it reads from
 * BrainyAIClaw) keeps winning.
 *
 * @param previous - the profile this plugin wrote last time, or undefined on a first run.
 * @param current - the profile stored in the profile right now.
 * @param next - the profile this pass produced from BrainyAIClaw's catalog.
 * @returns `next` with the person's edits layered back in.
 */
function mergeUserEdits(previous, current, next) {
  // Always hand back a fresh object and a fresh models array: returning the
  // caller's own profile would let a later edit mutate this pass's baseline.
  const base = { ...next, models: (Array.isArray(next.models) ? next.models : []).map((model) => ({ ...model })) }
  if (!isRecord(current)) return base
  // The endpoint, credential reference, headers and compat block are the
  // plugin's: they describe how to reach BrainyAIClaw, not what it serves.
  const merged = base
  // No baseline yet (first run after this version, or a deleted baseline file):
  // treat this pass's own output as the baseline. Everything in the stored
  // profile then differs from it exactly where a person changed something, so
  // nothing they did is thrown away on the first pass either.
  const baseline = isRecord(previous) ? previous : next
  const previousModels = new Map()
  if (Array.isArray(baseline.models)) {
    for (const model of baseline.models) {
      if (isRecord(model) && typeof model.id === 'string') previousModels.set(model.id, model)
    }
  }
  // Fields a person may own per model. Everything else (context window,
  // max tokens, compat) stays the plugin's, unless it never had a value.
  const EDITABLE = ['name', 'input', 'reasoningEfforts', 'maxTokens']
  const kept = base.models.map((model) => {
    const before = previousModels.get(model.id)
    const now = Array.isArray(current.models)
      ? current.models.find((item) => isRecord(item) && item.id === model.id)
      : undefined
    if (!isRecord(now)) return model
    const result = { ...model }
    for (const field of EDITABLE) {
      const pluginHad = isRecord(before) ? stableStringify(before[field]) : undefined
      const personHas = stableStringify(now[field])
      // The person's value wins only when it differs from what the plugin last
      // wrote — otherwise it is the plugin's own old value coming back around.
      if (personHas !== undefined && personHas !== pluginHad) result[field] = now[field]
    }
    return result
  })
  // A model the plugin wrote last time but that is GONE from the stored list was
  // deleted on the Models page. Without this the next pass would simply write it
  // back, which is what made a deletion look like a no-op.
  const dropped = new Set()
  if (isRecord(previous) && Array.isArray(previous.models) && Array.isArray(current.models)) {
    const stillThere = new Set(current.models.filter(isRecord).map((model) => model.id))
    for (const model of previous.models) {
      if (isRecord(model) && typeof model.id === 'string' && !stillThere.has(model.id)) dropped.add(model.id)
    }
  }
  const mergedModels = dropped.size === 0
    ? kept
    : kept.filter((model) => !dropped.has(model.id))
  // Models the person added on the Models page are not in BrainyAIClaw's
  // catalog, so nothing else would ever produce them: keep them as they are.
  const known = new Set(mergedModels.map((model) => model.id))
  if (Array.isArray(current.models)) {
    for (const model of current.models) {
      if (!isRecord(model) || typeof model.id !== 'string' || known.has(model.id)) continue
      // A model the plugin wrote before and BrainyAIClaw stopped offering is
      // gone on purpose; one it never wrote was added by hand.
      if (previousModels.has(model.id)) continue
      // Fill what the page may not have collected: pi-ai needs a positive
      // capacity on every model and the Models page names the model by `name`.
      // The route-level fallbacks cover the capacities; these keep the row
      // readable instead of blank.
      const added = { ...model }
      if (typeof added.name !== 'string' || added.name === '') added.name = added.id
      if (!Array.isArray(added.input) || added.input.length === 0) added.input = ['text']
      mergedModels.push(added)
      known.add(model.id)
    }
  }
  merged.models = mergedModels
  return merged
}

function tokenExpiry(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'))
    return typeof payload.exp === 'number' ? new Date(payload.exp * 1000).toISOString() : undefined
  } catch {
    return undefined
  }
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * A settings write goes through the HMR transaction queue, which refuses to
 * start while the profile is still mounting this plugin. Wait that window out
 * instead of giving up on the first activation pass.
 */
async function writeProviderProfileEventually(settings, profile) {
  const deadline = Date.now() + 20_000
  for (;;) {
    try {
      return await writeProviderProfile(settings, profile)
    } catch (error) {
      const message = String(error?.message ?? error)
      if (!/HMR transactions cannot be nested/iu.test(message) || Date.now() >= deadline) throw error
      await delay(750)
    }
  }
}

/** Read the freshest BrainyAIClaw facts; a missing installation is not an error here. */
async function readBrainyAIClaw(sourcePath) {
  const dirs = candidateDataDirs(sourcePath)
  let token
  let commonPath
  for (const dir of dirs) {
    for (const candidate of commonConfigCandidates(dir)) {
      const document = await readJsonFile(candidate)
      const value = cleanText(document?.claw_user_token)
      if (value !== '') {
        token = value
        commonPath = candidate
        break
      }
    }
    if (token !== undefined) break
  }
  let provider
  let openClawPath
  for (const dir of dirs) {
    for (const candidate of openClawCandidates(dir)) {
      const document = await readJsonFile(candidate)
      const value = pickClawProvider(document)
      if (value !== undefined) {
        provider = value
        openClawPath = candidate
        break
      }
    }
    if (provider !== undefined) break
  }
  return { token, commonPath, provider, openClawPath }
}

/** One full sync: credentials, provider profile, default-model repair and health snapshot. */
async function syncNow(api) {
  const { ctx, config, settings, credentials } = api
  const cache = (await readJsonFile(cacheFile())) ?? {}
  const previousHealth = (await readJsonFile(healthFile())) ?? {}
  const preferences = readPreferences(config)
  const health = {
    provider: PROVIDER_ID,
    displayName: PROVIDER_NAME,
    credentialRef: CREDENTIAL_REF,
    at: new Date().toISOString(),
  }
  let token
  let provider
  let commonPath
  let openClawPath
  try {
    const facts = await readBrainyAIClaw(config.sourcePath)
    token = facts.token
    provider = facts.provider
    commonPath = facts.commonPath
    openClawPath = facts.openClawPath
  } catch (error) {
    warn('cannot read BrainyAIClaw configuration', error)
    health.readError = String(error?.message ?? error)
  }

  let upstream = normalizeBaseURL(config.upstreamBaseURL)
  let headers = {}
  let timeoutMs = 600_000
  let rawModels = []
  let usedCache = false
  if (provider !== undefined) {
    const base = typeof provider.baseUrl === 'string' ? provider.baseUrl : ''
    if (upstream === '') {
      upstream = base !== '' && !isLocalUrl(base)
        ? normalizeBaseURL(base)
        : (await upstreamFromInstall()) ?? normalizeBaseURL(cache.upstream) ?? FALLBACK_UPSTREAM
    }
    headers = stringHeaders(provider.headers)
    timeoutMs = timeoutOf(provider.timeoutSeconds)
    rawModels = Array.isArray(provider.models) ? provider.models : []
  } else {
    usedCache = Array.isArray(cache.models) && cache.models.length > 0
    upstream = upstream || normalizeBaseURL(cache.upstream) || FALLBACK_UPSTREAM
    headers = stringHeaders(cache.headers)
    timeoutMs = Number.isFinite(cache.timeoutMs) ? cache.timeoutMs : 600_000
    rawModels = Array.isArray(cache.models) ? cache.models : []
  }

  // Remember what the probe uses: it talks to the gateway itself, so it needs
  // the same endpoint and deployment headers as the route.
  api.endpoint = { upstream, headers, timeoutMs }

  // Token: keep BrainyAIClaw's current value authoritative. If BrainyAIClaw has
  // no token right now the stored credential (possibly seeded by an earlier
  // run) stays in place, so the route keeps working after BrainyAIClaw is gone.
  if (token !== undefined) {
    try {
      const current = await credentials.resolve(CREDENTIAL_REF)
      if (current?.value !== token) {
        await credentials.set(CREDENTIAL_REF, token)
        health.credential = current === undefined ? 'seeded' : 'rotated'
      } else {
        health.credential = 'current'
      }
      health.credentialError = null
    } catch (error) {
      health.credential = 'error'
      health.credentialError = String(error?.message ?? error)
      warn('cannot store the BrainyAIClaw token', error)
    }
  } else {
    try {
      const current = await credentials.resolve(CREDENTIAL_REF)
      health.credential = current?.value ? 'cached' : 'missing'
      health.credentialError = null
    } catch (error) {
      health.credential = 'error'
      health.credentialError = String(error?.message ?? error)
    }
    health.readError = health.readError ?? 'BrainyAIClaw claw_user_token not found; using the stored credential when present'
  }
  if (token !== undefined) health.tokenExpiresAt = tokenExpiry(token)

  const models = buildModels(rawModels, preferences)
  health.modelCount = models.length
  health.models = models.map((model) => model.id)
  health.usedCache = usedCache
  health.source = {
    ...(commonPath === undefined ? {} : { credentials: commonPath }),
    ...(openClawPath === undefined ? {} : { catalog: openClawPath }),
  }

  if (models.length > 0 && upstream !== '') {
    const profile = {
      displayName: PROVIDER_NAME,
      api: 'openai-completions',
      baseURL: upstream,
      apiKeyEnv: CREDENTIAL_REF,
      timeoutMs,
      headers,
      compat: {
        supportsStore: false,
        supportsReasoningEffort: true,
        supportsUsageInStreaming: true,
        supportsFinishReason: true,
      },
      models,
    }
    health.upstream = upstream
    try {
      health.profileWritten = await writeProviderProfileEventually(settings, profile)
    } catch (error) {
      health.writeError = String(error?.message ?? error)
      warn('cannot write the BAC provider profile', error)
    }
  } else {
    health.writeError = 'No BrainyAIClaw catalog is available yet'
  }

  if (provider !== undefined && rawModels.length > 0) {
    try {
      await writeJsonFile(cacheFile(), {
        upstream,
        headers,
        timeoutMs,
        models: rawModels,
        at: new Date().toISOString(),
      })
    } catch (error) {
      warn('cannot write the sync cache', error)
    }
  }

  health.providerActive = await waitForRoute(ctx, 4000)
  if (health.providerActive === true) {
    try {
      const routes = ctx.llm.listProviders().map((item) => item.id)
      const selection = ctx.agentDefaultModel?.currentSelection?.()
      if (selection !== undefined && !routes.includes(selection.provider) && models[0] !== undefined) {
        await ctx.agentDefaultModel.saveSelection({ provider: PROVIDER_ID, model: models[0].id })
        health.defaultModel = { provider: PROVIDER_ID, model: models[0].id }
        note(`default model moved to ${PROVIDER_ID}/${models[0].id} because ${selection.provider} is no longer available`)
      }
    } catch (error) {
      warn('cannot repair the default model', error)
    }
    const lastSmokeAt = typeof previousHealth?.smoke?.at === 'string' ? Date.parse(previousHealth.smoke.at) : 0
    const smokeStale = Number.isFinite(lastSmokeAt) ? Date.now() - lastSmokeAt > 3_600_000 : true
    if (models[0] !== undefined && (health.profileWritten === true || smokeStale)) {
      health.smoke = await smokeTest(ctx, models[0].id)
      if (health.smoke.ok) note(`smoke call passed: ${models[0].id} in ${health.smoke.latencyMs}ms`)
      else warn(`smoke call failed: ${health.smoke.error ?? health.smoke.finish}`)
    } else if (previousHealth?.smoke !== undefined) {
      health.smoke = previousHealth.smoke
    }
  }

  try {
    await writeJsonFile(healthFile(), health)
  } catch (error) {
    warn('cannot write the health snapshot', error)
  }
  return health
}

/** One tiny model call that proves DSH → pi-ai → BAC works with the stored credential. */
async function smokeTest(ctx, model) {
  const startedAt = Date.now()
  let text = ''
  let finish
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('smoke call timed out')), 60_000)
  timer.unref?.()
  try {
    for await (const chunk of ctx.llm.stream({
      provider: PROVIDER_ID,
      model,
      maxTokens: 64,
      signal: controller.signal,
      messages: [{
        role: 'user',
        content: [{ type: 'text', text: 'Reply with exactly one word: ready' }],
      }],
    })) {
      if (chunk.type === 'text-delta') text += chunk.text
      else if (chunk.type === 'finish') finish = chunk.reason
    }
    const failed = finish?.kind === 'error' || finish?.kind === 'aborted'
    return {
      model,
      ok: !failed && (finish?.kind === 'stop' || finish?.kind === 'tool-calls'),
      finish: finish?.kind ?? null,
      text: text.slice(0, 120),
      latencyMs: Date.now() - startedAt,
      at: new Date().toISOString(),
    }
  } catch (error) {
    return {
      model,
      ok: false,
      finish: 'error',
      text: text.slice(0, 120),
      error: String(error?.message ?? error),
      latencyMs: Date.now() - startedAt,
      at: new Date().toISOString(),
    }
  } finally {
    clearTimeout(timer)
  }
}

function readPreferences(config) {
  const ref = config.modelPreferences
  if (ref !== undefined && typeof ref.get === 'function') {
    const value = ref.get()
    return Array.isArray(value) ? value : []
  }
  return Array.isArray(config.modelPreferences) ? config.modelPreferences : []
}

function readVolatile(config, key, fallback) {
  const ref = config[key]
  if (ref !== undefined && typeof ref.get === 'function') {
    const value = ref.get()
    return value === undefined ? fallback : value
  }
  return config[key] === undefined ? fallback : config[key]
}

/**
 * The profile this plugin wrote last time, used as the "before" side of the
 * three-way merge in {@link mergeUserEdits}. It survives a plugin reload
 * because it lives beside the sync cache rather than in memory.
 */
function baselineFile() {
  return join(dshHome(), 'brainyaiclaw-provider-baseline.json')
}

function readLastWritten(settings) {
  const path = baselineFile()
  try {
    const document = JSON.parse(readFileSync(path, 'utf8'))
    return isRecord(document?.profile) ? document.profile : undefined
  } catch {
    return undefined
  }
}

function rememberWritten(settings, profile) {
  const path = baselineFile()
  try {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, `${JSON.stringify({ at: new Date().toISOString(), profile }, null, 2)}\n`, 'utf8')
  } catch (error) {
    warn('cannot record the provider baseline', error)
  }
}

/** Write the route profile into the pi-ai providers dict; skip identical writes. */
async function writeProviderProfile(settings, profile) {
  let descriptor = settings.describe().find((item) => item.ns === PI_AI_NS)
  if (descriptor === undefined) throw new Error(`settings namespace "${PI_AI_NS}" is not mounted`)
  // Compare against the RAW user layer, not the resolved value: the resolved
  // value carries every schema default, so it could never equal the profile
  // this plugin writes and the route would be rewritten on every pass.
  const readCurrent = () => (isRecord(descriptor.user) && isRecord(descriptor.user.providers)
    ? descriptor.user.providers[PROVIDER_ID]
    : undefined)
  const previous = readLastWritten(settings)
  const merged = mergeUserEdits(previous, readCurrent(), profile)
  if (readCurrent() !== undefined && stableStringify(readCurrent()) === stableStringify(merged)) {
    // Even when the visible profile is already right, the baseline must move so
    // the next pass can still tell the person's edits from the plugin's.
    rememberWritten(settings, profile)
    return false
  }
  try {
    await settings.mutate(PI_AI_NS, [{ op: 'set', path: ['providers', PROVIDER_ID], value: merged }], descriptor.revision)
  } catch (error) {
    if (!/conflict/iu.test(String(error?.message ?? error))) throw error
    descriptor = settings.describe().find((item) => item.ns === PI_AI_NS)
    if (descriptor === undefined) throw error
    const retried = mergeUserEdits(previous, readCurrent(), profile)
    await settings.mutate(PI_AI_NS, [{ op: 'set', path: ['providers', PROVIDER_ID], value: retried }], descriptor.revision)
    rememberWritten(settings, profile)
    return true
  }
  // The baseline records what the PLUGIN wanted, never the merged result: with
  // the merged value stored, the person's next edit would look like the
  // plugin's own and be reset on the pass after that.
  rememberWritten(settings, profile)
  return true
}

async function waitForRoute(ctx, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    if (ctx.llm.listProviders().some((item) => item.id === PROVIDER_ID)) return true
    if (Date.now() >= deadline) return false
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

/**
 * One chat call straight to BrainyAIClaw's gateway. The probe must not go
 * through `ctx.llm`: the pi-ai adapter refuses content and efforts a model's
 * declared profile rejects, which is exactly what this test exists to measure.
 */
/** Resolve the endpoint the route uses, reading BrainyAIClaw (then the cache) when sync has not run yet. */
async function resolveEndpoint(api) {
  if (api.endpoint !== undefined && api.endpoint.upstream !== '') return api.endpoint
  const cache = (await readJsonFile(cacheFile())) ?? {}
  let upstream = normalizeBaseURL(api.config.upstreamBaseURL)
  let headers = {}
  let timeoutMs = 600_000
  try {
    const facts = await readBrainyAIClaw(api.config.sourcePath)
    if (facts.provider !== undefined) {
      const base = typeof facts.provider.baseUrl === 'string' ? facts.provider.baseUrl : ''
      if (upstream === '') {
        upstream = base !== '' && !isLocalUrl(base)
          ? normalizeBaseURL(base)
          : (await upstreamFromInstall()) ?? normalizeBaseURL(cache.upstream) ?? FALLBACK_UPSTREAM
      }
      headers = stringHeaders(facts.provider.headers)
      timeoutMs = timeoutOf(facts.provider.timeoutSeconds)
    }
  } catch {
    // Fall through to the cache.
  }
  if (upstream === '') upstream = normalizeBaseURL(cache.upstream) || FALLBACK_UPSTREAM
  if (Object.keys(headers).length === 0) headers = stringHeaders(cache.headers)
  if (!Number.isFinite(timeoutMs)) timeoutMs = Number.isFinite(cache.timeoutMs) ? cache.timeoutMs : 600_000
  api.endpoint = { upstream, headers, timeoutMs }
  return api.endpoint
}

async function callGateway(api, signal, { model, content, reasoningEffort, maxTokens }) {
  const endpoint = await resolveEndpoint(api)
  if (endpoint.upstream === '') throw new Error('BAC endpoint is not resolved yet')
  const credential = await api.credentials.resolve(CREDENTIAL_REF)
  const token = cleanText(credential?.value)
  if (token === '') throw new Error(`credential ${CREDENTIAL_REF} is not configured`)
  const startedAt = Date.now()
  const response = await fetch(`${endpoint.upstream}/chat/completions`, {
    method: 'POST',
    headers: {
      ...endpoint.headers,
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      model,
      stream: false,
      max_tokens: maxTokens,
      messages: [{ role: 'user', content }],
      ...reasoningEffort === undefined ? {} : { reasoning_effort: reasoningEffort },
    }),
    signal,
  })
  const body = await response.text()
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${body.slice(0, 160)}`)
  }
  let document
  try {
    document = JSON.parse(body)
  } catch {
    throw new Error(`unreadable reply: ${body.slice(0, 160)}`)
  }
  const message = document?.choices?.[0]?.message ?? {}
  const text = typeof message.content === 'string' ? message.content : ''
  const thinking = [message.reasoning, message.reasoning_content]
    .filter((item) => typeof item === 'string')
    .join('')
  return { text, thinking, latencyMs: Date.now() - startedAt }
}

/** Answer whether a red square reached the model: it must name the colour. */
function imageAnswerLooksInformed(text) {
  return /红|red|crimson|scarlet|色|colour|color/i.test(text)
}

/** Probe one model: text, image, then every reasoning level. */
async function probeModel(api, model, isLive = () => true) {
  // The stored shape stays small on purpose: this result is written into the
  // profile patch, so it keeps flags and timings, never reply text.
  const result = {
    model,
    at: new Date().toISOString(),
    running: false,
    textOk: false,
    textMs: 0,
    imageOk: false,
    imageMs: 0,
    levels: [],
    suggestedLevels: {},
    complete: false,
    note: '',
  }
  const aborted = new AbortController()
  const stop = () => { aborted.abort(new Error('probe cancelled')) }
  // A slow gateway plus eight calls needs a generous ceiling; each call has its
  // own timeout, so one stuck request cannot consume the whole budget.
  const deadline = setTimeout(stop, 600_000)
  deadline.unref?.()
  const once = async (options, timeoutMs) => {
    const timer = new AbortController()
    const cap = setTimeout(() => timer.abort(new Error('probe timed out')), timeoutMs)
    cap.unref?.()
    try {
      return await callGateway(api, AbortSignal.any([aborted.signal, timer.signal]), options)
    } finally {
      clearTimeout(cap)
    }
  }
  try {
    try {
      const reply = await once({
        model,
        maxTokens: 32,
        content: 'Reply with exactly one word: ready',
      }, 90_000)
      result.textOk = reply.text.trim() !== ''
      result.textMs = reply.latencyMs
    } catch (error) {
      result.note = `text: ${String(error?.message ?? error).slice(0, 140)}`
    }
    if (!isLive()) return result

    try {
      const reply = await once({
        model,
        maxTokens: 96,
        content: [
          { type: 'text', text: '这张图片是什么颜色？只回答颜色。' },
          { type: 'image_url', image_url: { url: `data:image/png;base64,${TEST_IMAGE}` } },
        ],
      }, 90_000)
      const informed = imageAnswerLooksInformed(reply.text)
      result.imageOk = informed
      result.imageMs = reply.latencyMs
      if (!informed && result.note === '') result.note = 'image: reply did not name the colour'
    } catch (error) {
      if (result.note === '') result.note = `image: ${String(error?.message ?? error).slice(0, 140)}`
    }

    for (const level of LEVELS) {
      if (!isLive()) break
      try {
        const reply = await once({
          model,
          maxTokens: 384,
          reasoningEffort: level,
          content: '计算 17×23，逐个步骤简要说明，最后一行只写结果数字。',
        }, 90_000)
        const answered = /\d/.test(reply.text)
        result.levels.push({
          level,
          ok: answered,
          ms: reply.latencyMs,
        })
        if (answered) result.suggestedLevels[level] = level
        else if (result.note === '') result.note = `${level}: reply carried no result`
      } catch (error) {
        result.levels.push({ level, ok: false, ms: 0 })
        if (result.note === '') result.note = `${level}: ${String(error?.message ?? error).slice(0, 140)}`
      }
    }
    if (Object.keys(result.suggestedLevels).length === 0) {
      // Keep the route serviceable: an endpoint that refused every explicit
      // level still works with the default set.
      result.suggestedLevels = { ...DEFAULT_LEVELS }
    }
    result.complete = isLive() && result.levels.length === LEVELS.length
    if (!result.complete && result.note === '') result.note = 'probe interrupted'
  } finally {
    clearTimeout(deadline)
  }
  return result
}

/** Store one probe result through the config editor, which keeps volatile fields live. */
async function writeProbeResult(ctx, model, result) {
  const entry = ctx.fiber.entry
  const editor = ctx.get('configEditor')
  if (entry === undefined || editor === undefined) throw new Error('probe results cannot be stored in this profile')
  await editor.edit(entry, (current) => {
    const probeResults = isRecord(current?.probeResults) ? current.probeResults : {}
    return { ...current, probeResults: { ...probeResults, [model]: result } }
  })
}

/** Host plugin body. */
export function apply(ctx, rawConfig = {}) {
  const config = {
    sourcePath: cleanText(rawConfig.sourcePath),
    upstreamBaseURL: cleanText(rawConfig.upstreamBaseURL),
    syncIntervalMs: Number(rawConfig.syncIntervalMs) >= MIN_INTERVAL_MS
      ? Math.trunc(Number(rawConfig.syncIntervalMs))
      : DEFAULT_INTERVAL_MS,
    modelPreferences: rawConfig.modelPreferences,
    syncRevision: rawConfig.syncRevision,
    probeRequest: rawConfig.probeRequest,
    probeResults: rawConfig.probeResults,
  }

  ctx.inject(['settings', 'credentials'], (child) => {
    const api = { ctx, config, settings: child.settings, credentials: child.credentials, endpoint: undefined }
    let disposed = false
    let running = false
    let pending = false
    let timer
    let probing = false
    /** The request id each model is currently answering; a newer request replaces it. */
    const handledRequests = new Map()
    /** A request that arrived while another probe was running; started when that one ends. */
    let queuedRequest
    // A stored revision is not a fresh request: start from what was already there.
    let lastSyncRevision = Number(readVolatile(config, 'syncRevision', 0))

    /**
     * Run outside the HMR transaction that is mounting this plugin. A settings
     * write goes through that queue, which refuses nested transactions; a
     * timer or listener created inside the transaction inherits its async
     * context, so every sync has to cross this boundary, not just the first.
     */
    const outsideTransaction = (operation) => {
      const hmr = ctx.get('hmr')
      const executing = hmr?.executing
      if (executing !== undefined && typeof executing.exit === 'function') {
        executing.exit(operation)
        return
      }
      operation()
    }

    const run = () => {
      if (disposed) return
      if (running) {
        pending = true
        return
      }
      running = true
      syncNow(api)
        .catch((error) => warn('sync failed', error))
        .finally(() => {
          running = false
          if (pending && !disposed) {
            pending = false
            run()
          }
        })
    }

    /**
     * Answer one probe request from the BAC page. The stored result carries the
     * request id it answered, so a restart (which reloads the same request) does
     * not run the probe twice, and a newer request always replaces an older one.
     *
     * The result is written ONCE, when the run finishes. Writing a `running`
     * placeholder first would rewrite the profile patch, which hot-reloads this
     * very plugin and kills the run it was about to describe — the page shows
     * its own spinner for the important part, the wait.
     */
    const handleProbe = (request) => {
      if (!isRecord(request)) return
      const id = Number(request.id)
      const model = cleanText(request.model)
      if (!Number.isFinite(id) || id <= 0 || model === '') return
      const results = readVolatile(config, 'probeResults', {})
      const entry = isRecord(results) && isRecord(results[model]) ? results[model] : undefined
      const stored = entry === undefined ? 0 : Number(entry.requestId)
      if (Number.isFinite(stored) && stored === id) return
      // One probe runs at a time. A request that arrives mid-run is queued
      // rather than dropped: nothing would come back to retry it, and the page
      // would wait on a spinner that never resolves.
      if (probing) {
        if (handledRequests.get(model) !== id) queuedRequest = { id, model }
        return
      }
      probing = true
      handledRequests.set(model, id)
      const cancelled = () => handledRequests.get(model) !== id || disposed
      probeModel(api, model, () => !cancelled())
        .catch((error) => ({
          requestId: id,
          model,
          at: new Date().toISOString(),
          running: false,
          textOk: false,
          textMs: 0,
          imageOk: false,
          imageMs: 0,
          levels: [],
          suggestedLevels: { ...DEFAULT_LEVELS },
          complete: false,
          note: String(error?.message ?? error).slice(0, 160),
        }))
        .then((result) => writeProbeResult(ctx, model, { ...result, requestId: id, running: false }))
        .catch((error) => warn('cannot store probe result', error))
        .finally(() => {
          if (handledRequests.get(model) === id) handledRequests.delete(model)
          probing = false
          const next = queuedRequest
          queuedRequest = undefined
          if (next !== undefined && !disposed) {
            outsideTransaction(() => { handleProbe(next) })
          }
        })
    }

    child.effect(() => {
      outsideTransaction(run)
      // A request stored before this activation (a page ask, or a restart that
      // interrupted one) still has to run; the stored result skips a repeat.
      outsideTransaction(() => { handleProbe(readVolatile(config, 'probeRequest', undefined)) })
      timer = setInterval(() => outsideTransaction(run), config.syncIntervalMs)
      timer.unref?.()
      // A BAC preference save or a Models-page edit converges the route. Our
      // own profile write also lands here; the next pass compares equal and
      // stops, so this never loops.
      const off = child.on('settings/document-updated', (ns) => {
        if (ns === PI_AI_NS) outsideTransaction(run)
        if (ns !== OWN_NS) return
        outsideTransaction(() => {
          handleProbe(readVolatile(config, 'probeRequest', undefined))
          // Only an explicit sync request re-runs the sync; a probe result
          // write must not start one.
          const revision = Number(readVolatile(config, 'syncRevision', 0))
          if (!Number.isFinite(revision) || revision === lastSyncRevision) return
          lastSyncRevision = revision
          run()
        })
      })
      return () => {
        disposed = true
        if (timer !== undefined) clearInterval(timer)
        off()
      }
    })
  })
}
