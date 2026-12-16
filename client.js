window.__ModuleLoader__.load({
  id: '@local/brainyaiclaw',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useState } = React

    const NS = 'settings.brainyaiclaw'
    const OWN_NS = 'brainyaiclaw'
    const PI_AI_NS = 'llm-pi-ai'
    const PROVIDER_ID = 'bac'
    const CREDENTIAL_REF = 'BRAINYAICLAW_API_KEY'

    /** Levels a person may offer, in escalation order. `off` is handled by the switch. */
    const LEVELS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max']
    const LEVEL_LABEL = {
      minimal: 'Minimal',
      low: 'Low',
      medium: 'Medium',
      high: 'High',
      xhigh: 'XHigh',
      max: 'Max',
    }
    const DEFAULT_LEVELS = { low: 'low', medium: 'medium', high: 'high' }

    const zh = {
      nav: 'BAC 模型设置',
      title: 'BAC 模型设置',
      resync: '重新同步',
      resyncing: '同步中…',
      resyncRequested: '已请求重新同步。',
      statusLoading: '检查中…',
      statusConnected: '{count} 个模型',
      statusDisconnected: '未检测到供应商',
      statusFailed: '连接失败',
      fieldEndpoint: '地址',
      fieldKey: '密钥',
      fieldSource: '来源',
      sourceValue: 'BrainyAIClaw 本机配置',
      keyMissing: '未配置',
      save: '保存',
      saving: '保存中…',
      saved: '已保存',
      saveFailed: '保存失败，设置文档可能不可写。',
      unsaved: '未保存',
      readOnly: '设置文档为只读，无法保存。',
      noModels: '还没有同步到模型，请先登录 BrainyAIClaw，然后点击“重新同步”。',
      missingModel: 'BrainyAIClaw 未提供此模型',
      modelsTitle: '模型',
      modelsCount: '共 {count} 个 · {enabled} 启用',
      enable: '启用',
      name: '显示名称',
      namePlaceholder: 'BrainyAIClaw 默认名称',
      text: '文本',
      image: '图片',
      reasoning: '推理等级',
      reasoningOff: '不启用',
      test: '测试',
      testing: '测试中…',
      testHint: '测试会直连网关，检查文本、图片和各推理等级；约需 10–60 秒。',
      testText: '文本',
      testImage: '图片',
      testLevels: '推理',
      testApply: '应用测试结果',
      testApplied: '已按测试结果更新，记得保存。',
      testNote: '部分检测未通过（悬停查看详情）',
      testIncomplete: '上次测试被中断，可重新测试',
      testEmptyLevels: '无可用等级',
      probeRequested: '已开始测试，结果会自动出现。',
      probeFailed: '测试请求写入失败。',
      ok: '支持',
      no: '不支持',
      removeRow: '移除',
    }

    const en = {
      nav: 'BAC models',
      title: 'BAC models',
      resync: 'Sync now',
      resyncing: 'Syncing…',
      resyncRequested: 'Sync requested.',
      statusLoading: 'Checking…',
      statusConnected: '{count} models',
      statusDisconnected: 'Provider not detected',
      statusFailed: 'Connection failed',
      fieldEndpoint: 'Endpoint',
      fieldKey: 'Key',
      fieldSource: 'Source',
      sourceValue: 'Local BrainyAIClaw configuration',
      keyMissing: 'Not configured',
      save: 'Save',
      saving: 'Saving…',
      saved: 'Saved',
      saveFailed: 'Save failed; the settings document may be read-only.',
      unsaved: 'Unsaved',
      readOnly: 'The settings document is read-only.',
      noModels: 'No models synced yet. Sign in to BrainyAIClaw, then press “Sync now”.',
      missingModel: 'Not offered by BrainyAIClaw',
      modelsTitle: 'Models',
      modelsCount: '{count} total · {enabled} on',
      enable: 'Enabled',
      name: 'Display name',
      namePlaceholder: 'BrainyAIClaw default',
      text: 'Text',
      image: 'Image',
      reasoning: 'Reasoning levels',
      reasoningOff: 'Off',
      test: 'Test',
      testing: 'Testing…',
      testHint: 'The test calls the gateway directly and checks text, image and each reasoning level. It takes roughly 10–60 seconds.',
      testText: 'Text',
      testImage: 'Image',
      testLevels: 'Reasoning',
      testApply: 'Apply test result',
      testApplied: 'Updated from the test result. Remember to save.',
      testNote: 'Some checks failed (hover for details)',
      testIncomplete: 'The last run was interrupted; test again',
      testEmptyLevels: 'No level',
      probeRequested: 'Test started; results appear automatically.',
      probeFailed: 'Could not queue the test.',
      ok: 'Supported',
      no: 'Not supported',
      removeRow: 'Remove',
    }

    const S = {
      page: {
        display: 'flex', flexDirection: 'column', gap: '14px',
        width: '100%', maxWidth: '820px', padding: '2px 2px 24px', boxSizing: 'border-box',
      },
      headRow: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
      title: { margin: 0, fontSize: '17px', fontWeight: 600, color: 'var(--dsw-alias-label-primary)' },
      pill: {
        display: 'inline-flex', alignItems: 'center', gap: '6px',
        padding: '2px 9px', borderRadius: '999px', fontSize: '12px',
        border: '1px solid var(--dsw-alias-border-l1)',
        color: 'var(--dsw-alias-label-secondary)', background: 'var(--dsw-alias-bg-layer-1)',
      },
      dot: (tone) => ({
        width: '7px', height: '7px', borderRadius: '50%', flex: 'none',
        background: tone === 'ok'
          ? 'var(--dsw-alias-state-success-primary)'
          : tone === 'error'
            ? 'var(--dsw-alias-state-error-primary)'
            : tone === 'warn'
              ? 'var(--dsw-alias-state-warn-primary)'
              : 'var(--dsw-alias-state-idle-primary)',
      }),
      spacer: { flex: '1 1 auto' },
      button: {
        border: '1px solid var(--dsw-alias-border-l2)', background: 'transparent',
        color: 'var(--dsw-alias-label-primary)', borderRadius: '7px',
        padding: '4px 11px', fontSize: '12px', cursor: 'pointer', lineHeight: 1.5,
      },
      primary: {
        border: '1px solid var(--dsw-alias-brand-primary)', background: 'var(--dsw-alias-brand-primary)',
        color: 'var(--dsw-alias-bg-base)', borderRadius: '7px',
        padding: '4px 13px', fontSize: '12px', fontWeight: 500, cursor: 'pointer', lineHeight: 1.5,
      },
      quiet: { opacity: 0.5, cursor: 'default' },
      facts: {
        display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px 18px',
        padding: '10px 12px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '10px',
        background: 'var(--dsw-alias-bg-layer-1)',
      },
      fact: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 },
      factLabel: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' },
      mono: {
        fontSize: '12px', color: 'var(--dsw-alias-label-primary)', wordBreak: 'break-all',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      },
      plain: { fontSize: '12px', color: 'var(--dsw-alias-label-primary)' },
      sectionHead: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
      sectionTitle: { margin: 0, fontSize: '13px', fontWeight: 600, color: 'var(--dsw-alias-label-primary)' },
      count: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' },
      list: { display: 'flex', flexDirection: 'column', gap: '8px' },
      row: {
        display: 'flex', flexDirection: 'column', gap: '10px', padding: '11px 12px',
        border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '10px',
        background: 'var(--dsw-alias-bg-layer-1)',
      },
      rowOff: { opacity: 0.6 },
      rowHead: { display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 },
      modelId: {
        fontSize: '12px', color: 'var(--dsw-alias-label-primary)', wordBreak: 'break-all',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', minWidth: 0,
      },
      tag: {
        fontSize: '11px', padding: '0 6px', borderRadius: '5px', flex: 'none',
        color: 'var(--dsw-alias-label-secondary)', background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-border-l1)', lineHeight: '17px',
      },
      switch: (on, disabled) => ({
        width: '32px', height: '18px', borderRadius: '9px', border: 'none', padding: 0,
        background: on ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l2)',
        position: 'relative', cursor: disabled ? 'default' : 'pointer', flex: 'none',
        opacity: disabled ? 0.5 : 1,
      }),
      knob: (on) => ({
        width: '14px', height: '14px', borderRadius: '50%', background: 'var(--dsw-alias-bg-base)',
        position: 'absolute', top: '2px', left: on ? '16px' : '2px', transition: 'left 120ms ease',
      }),
      field: { display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0, flex: '1 1 220px' },
      // A field that is a direct child of the vertical card must not inherit the
      // horizontal row's flex-basis, which would become a 220px tall gap.
      blockField: { display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 },
      label: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' },
      input: {
        width: '100%', boxSizing: 'border-box', padding: '5px 8px', fontSize: '12px',
        color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-base)',
        border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '6px',
      },
      fieldRow: { display: 'flex', gap: '14px', flexWrap: 'wrap', alignItems: 'flex-start' },
      chips: { display: 'flex', gap: '6px', flexWrap: 'wrap' },
      chip: (on, disabled) => ({
        border: `1px solid ${on ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l2)'}`,
        background: on ? 'var(--dsw-alias-brand-primary)' : 'transparent',
        color: on ? 'var(--dsw-alias-bg-base)' : 'var(--dsw-alias-label-primary)',
        borderRadius: '999px', padding: '1px 9px', fontSize: '11px', lineHeight: '17px',
        cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1,
      }),
      testNote: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)', lineHeight: 1.6, margin: 0 },
      resultRow: {
        display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap',
        padding: '7px 9px', borderRadius: '7px',
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-border-l1)',
      },
      resultItem: (ok) => ({
        fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px',
        color: ok ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-label-secondary)',
      }),
      hint: {
        margin: 0, fontSize: '11px', lineHeight: 1.6,
        color: 'var(--dsw-alias-label-secondary)',
      },
      error: { margin: 0, fontSize: '11px', lineHeight: 1.6, color: 'var(--dsw-alias-state-error-primary)' },
      footer: {
        position: 'sticky', bottom: 0, zIndex: 1,
        display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap',
        padding: '9px 0 3px', background: 'var(--dsw-alias-bg-base)',
      },
      empty: {
        padding: '12px', border: '1px dashed var(--dsw-alias-border-l2)', borderRadius: '9px',
        fontSize: '12px', lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary)',
      },
    }

    function useForm(form) {
      const [snapshot, setSnapshot] = useState(() => form.getSnapshot())
      useEffect(() => {
        const update = () => setSnapshot(form.getSnapshot())
        update()
        return form.subscribe(update)
      }, [form])
      return snapshot
    }

    function format(t, key, values) {
      let text = t(key)
      for (const [name, value] of Object.entries(values ?? {})) {
        text = text.split(`{${name}}`).join(String(value))
      }
      return text
    }

    function isRecord(value) {
      return typeof value === 'object' && value !== null && !Array.isArray(value)
    }

    function modalitiesOf(list, fallback) {
      const filtered = Array.isArray(list) ? list.filter((item) => item === 'text' || item === 'image') : []
      return filtered.length > 0 ? filtered : fallback
    }

    function levelsOf(list) {
      if (!isRecord(list)) return undefined
      const declared = LEVELS.filter((level) => typeof list[level] === 'string' && list[level] !== '')
      return declared.length === 0 ? undefined : declared
    }

    function buildRows(piValue, prefsValue) {
      const provider = isRecord(piValue) && isRecord(piValue.providers) ? piValue.providers[PROVIDER_ID] : undefined
      const models = isRecord(provider) && Array.isArray(provider.models) ? provider.models : []
      const preferences = isRecord(prefsValue) && Array.isArray(prefsValue.modelPreferences)
        ? prefsValue.modelPreferences
        : []
      const results = isRecord(prefsValue) && isRecord(prefsValue.probeResults) ? prefsValue.probeResults : {}
      const byId = new Map()
      for (const pref of preferences) {
        if (isRecord(pref) && typeof pref.id === 'string' && pref.id !== '') byId.set(pref.id, pref)
      }
      const rows = []
      const seen = new Set()
      for (const model of models) {
        if (!isRecord(model) || typeof model.id !== 'string' || model.id === '' || seen.has(model.id)) continue
        seen.add(model.id)
        const pref = byId.get(model.id)
        const baseInput = modalitiesOf(model.input, ['text'])
        const baseLevels = model.reasoningEfforts === false ? [] : (levelsOf(model.reasoningEfforts) ?? [])
        const savedName = typeof pref?.name === 'string' && pref.name.trim() !== '' ? pref.name : undefined
        const savedInput = Array.isArray(pref?.input) && pref.input.length > 0
          ? modalitiesOf(pref.input, baseInput)
          : undefined
        const savedLevels = pref?.reasoning === false ? [] : levelsOf(pref?.levels)
        rows.push({
          id: model.id,
          live: true,
          name: savedName ?? (typeof model.name === 'string' ? model.name : model.id),
          enabled: true,
          input: savedInput ?? baseInput.slice(),
          levels: savedLevels ?? baseLevels.slice(),
          baseName: typeof model.name === 'string' && model.name !== '' ? model.name : model.id,
          baseInput,
          baseLevels,
          savedName,
          savedInput,
          savedLevels,
          test: isRecord(results[model.id]) ? results[model.id] : undefined,
        })
      }
      for (const pref of preferences) {
        if (!isRecord(pref) || typeof pref.id !== 'string' || pref.id === '' || seen.has(pref.id)) continue
        seen.add(pref.id)
        rows.push({
          id: pref.id,
          live: false,
          name: typeof pref.name === 'string' ? pref.name : '',
          enabled: pref.enabled !== false,
          input: Array.isArray(pref.input) && pref.input.length > 0 ? modalitiesOf(pref.input, ['text']) : ['text'],
          levels: pref.reasoning === false ? [] : (levelsOf(pref.levels) ?? []),
          baseName: typeof pref.name === 'string' && pref.name !== '' ? pref.name : pref.id,
          baseInput: ['text'],
          baseLevels: [],
          savedName: typeof pref.name === 'string' ? pref.name : undefined,
          savedInput: Array.isArray(pref.input) && pref.input.length > 0 ? modalitiesOf(pref.input, ['text']) : undefined,
          savedLevels: pref.reasoning === false ? [] : levelsOf(pref.levels),
          test: isRecord(results[pref.id]) ? results[pref.id] : undefined,
        })
      }
      if (preferences.length === 0) return rows
      // Keep the saved preference order so a switched-off model stays in place.
      const order = new Map()
      preferences.forEach((pref, index) => {
        if (isRecord(pref) && typeof pref.id === 'string') order.set(pref.id, index)
      })
      return rows
        .map((row, index) => ({ row, index }))
        .sort((left, right) => {
          const leftOrder = order.has(left.row.id) ? order.get(left.row.id) : Number.MAX_SAFE_INTEGER
          const rightOrder = order.has(right.row.id) ? order.get(right.row.id) : Number.MAX_SAFE_INTEGER
          return leftOrder - rightOrder || left.index - right.index
        })
        .map((entry) => entry.row)
    }

    function toggle(list, value) {
      return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
    }

    function Toggle({ checked, disabled, label, onChange }) {
      return h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': checked ? 'true' : 'false',
        'aria-label': label,
        disabled,
        style: S.switch(checked, disabled),
        onClick: () => { onChange(!checked) },
      }, h('span', { style: S.knob(checked), 'aria-hidden': 'true' }))
    }

    function Chip({ on, disabled, children, onClick }) {
      return h('button', {
        type: 'button',
        'aria-pressed': on ? 'true' : 'false',
        disabled,
        style: S.chip(on, disabled),
        onClick,
      }, children)
    }

    function ModelRow({ row, t, editable, saving, onUpdate, onToggleLevel, onToggleInput, onTest, probeBusy }) {
      const test = row.test
      const running = probeBusy
      const showResult = isRecord(test)
      const suggested = isRecord(test?.suggestedLevels)
        ? LEVELS.filter((level) => typeof test.suggestedLevels[level] === 'string')
        : []
      const probedText = test?.textOk === true
      const probedImage = test?.imageOk === true
      const disabled = saving || !editable
      return h('div', {
        style: { ...S.row, ...(row.enabled ? {} : S.rowOff) },
      },
        h('div', { style: S.rowHead },
          h(Toggle, {
            checked: row.enabled,
            disabled,
            label: `${t('enable')}: ${row.id}`,
            onChange: (next) => { onUpdate(row.id, { enabled: next }) },
          }),
          h('span', { style: S.modelId, title: row.id }, row.id),
          !row.enabled ? h('span', { style: S.tag }, t('reasoningOff')) : null,
          !row.live ? h('span', { style: S.tag }, t('missingModel')) : null,
          h('span', { style: S.spacer }),
          h('button', {
            type: 'button',
            style: { ...S.button, ...((disabled || probeBusy || running) ? S.quiet : {}) },
            disabled: disabled || probeBusy || running,
            onClick: () => { onTest(row) },
          }, running ? t('testing') : t('test'))),

        h('div', { style: S.fieldRow },
          h('div', { style: S.field },
            h('span', { style: S.label }, t('name')),
            h('input', {
              type: 'text',
              style: S.input,
              value: row.name,
              placeholder: row.baseName,
              disabled,
              'aria-label': `${t('name')}: ${row.id}`,
              onChange: (event) => { onUpdate(row.id, { name: event.target.value }) },
            })),
          h('div', { style: S.field, flex: '0 0 auto' },
            h('span', { style: S.label }, `${t('text')} / ${t('image')}`),
            h('div', { style: S.chips },
              h(Chip, {
                on: row.input.includes('text'),
                disabled,
                onClick: () => { onToggleInput(row, 'text') },
              }, t('text')),
              h(Chip, {
                on: row.input.includes('image'),
                disabled,
                onClick: () => { onToggleInput(row, 'image') },
              }, t('image'))))),
        h('div', { style: S.blockField },
          h('span', { style: S.label }, t('reasoning')),
          h('div', { style: S.chips },
            h(Chip, {
              on: row.levels.length === 0,
              disabled,
              onClick: () => { onUpdate(row.id, { levels: [] }) },
            }, t('reasoningOff')),
            LEVELS.map((level) => h(Chip, {
              key: level,
              on: row.levels.includes(level),
              disabled,
              onClick: () => { onToggleLevel(row, level) },
            }, LEVEL_LABEL[level])))),

        showResult
          ? h('div', { style: S.resultRow },
            h('span', { style: S.resultItem(probedText) },
              `${t('testText')} ${probedText ? '✓' : '✕'}`),
            h('span', { style: S.resultItem(probedImage) },
              `${t('testImage')} ${probedImage ? '✓' : '✕'}`),
            h('span', { style: S.resultItem(suggested.length > 0) },
              `${t('testLevels')} ${suggested.length === 0
                ? t('testEmptyLevels')
                : suggested.map((level) => LEVEL_LABEL[level]).join(' / ')}`),
            typeof test?.at === 'string' && test.at !== ''
              ? h('span', { style: S.resultItem(false) }, new Date(test.at).toLocaleTimeString())
              : null,
            h('span', { style: S.spacer }),
            suggested.length > 0
              ? h('button', {
                type: 'button',
                style: { ...S.button, ...(disabled ? S.quiet : {}) },
                disabled,
                onClick: () => {
                  const probed = [
                    ...(probedText ? ['text'] : []),
                    ...(probedImage ? ['image'] : []),
                  ]
                  onUpdate(row.id, {
                    levels: suggested,
                    input: probed.length === 0 ? row.input : probed,
                  }, t('testApplied'))
                },
              }, t('testApply'))
              : null,
            test?.complete === false
              ? h('span', { style: S.error, title: typeof test?.note === 'string' ? test.note : '' }, t('testIncomplete'))
              : typeof test?.note === 'string' && test.note !== ''
                ? h('span', { style: S.error, title: test.note }, t('testNote'))
                : null)
          : null)
    }

    function ModelsPage(props) {
      const { ctx, t, forms } = props
      const prefs = useForm(forms.prefs)
      const piAi = useForm(forms.piAi)
      const [live, setLive] = useState({ status: 'loading' })
      const [draft, setDraft] = useState(null)
      const [dirty, setDirty] = useState(false)
      const [saving, setSaving] = useState(false)
      const [syncing, setSyncing] = useState(false)
      const [notice, setNotice] = useState(undefined)
      const [syncNotice, setSyncNotice] = useState(undefined)

      const load = useCallback(async () => {
        try {
          const [catalog, credentials] = await Promise.all([
            ctx.remote.models.catalog(),
            ctx.remote.credentials.describe([CREDENTIAL_REF]),
          ])
          setLive({
            status: 'ready',
            group: catalog.ok ? catalog.value.groups.find((item) => item.id === PROVIDER_ID) : undefined,
            failure: catalog.ok ? catalog.value.failures.find((item) => item.id === PROVIDER_ID) : undefined,
            catalogError: catalog.ok ? undefined : catalog.error.message,
            credential: credentials.ok ? credentials.value[CREDENTIAL_REF] : undefined,
            credentialError: credentials.ok ? undefined : credentials.error.message,
          })
        } catch (error) {
          setLive({ status: 'ready', catalogError: String(error?.message ?? error) })
        }
      }, [ctx])

      useEffect(() => {
        void load()
        const disposers = [
          ctx.remote.$on('llm/adapters-updated', () => { void load() }),
          ctx.remote.$on('settings/document-updated', () => { void load() }),
          ctx.remote.$on('credentials/reference-updated', () => { void load() }),
          ctx.on('connection/reset', () => { void load() }),
        ]
        return () => {
          for (const dispose of disposers) {
            try { dispose() } catch { /* already withdrawn */ }
          }
        }
      }, [ctx, load])

      useEffect(() => {
        if (dirty) return
        setDraft(buildRows(piAi.value, prefs.value))
      }, [dirty, piAi.value, prefs.value])

      // Probe results arrive through the same settings document; keep the draft
      // in place and only refresh the result blocks.
      useEffect(() => {
        const results = isRecord(prefs.value) && isRecord(prefs.value.probeResults) ? prefs.value.probeResults : {}
        setDraft((current) => (current === null
          ? current
          : current.map((row) => (isRecord(results[row.id]) ? { ...row, test: results[row.id] } : { ...row, test: undefined }))))
      }, [prefs.value])

      const rows = draft ?? []
      const writable = prefs.status === 'ready' ? prefs.writable !== false : true
      const editable = prefs.status === 'ready' && prefs.writable !== false
      const provider = isRecord(piAi.value) && isRecord(piAi.value.providers)
        ? piAi.value.providers[PROVIDER_ID]
        : undefined
      const endpoint = isRecord(provider) && typeof provider.baseURL === 'string' ? provider.baseURL : ''
      const keyConfigured = live.credential?.configured === true
      const masked = keyConfigured
        ? (typeof live.credential?.masked === 'string' && live.credential.masked !== '' ? live.credential.masked : '••••••••')
        : ''
      const maskedText = masked.length > 24 ? `${masked.slice(0, 6)}…${masked.slice(-4)}` : masked
      const modelCount = Array.isArray(provider?.models) ? provider.models.length : 0
      const probeResults = isRecord(prefs.value) && isRecord(prefs.value.probeResults) ? prefs.value.probeResults : {}
      // The host writes only finished results, so "busy" is this page's own
      // request still waiting for one: the request id is not answered yet.
      const request = isRecord(prefs.value) && isRecord(prefs.value.probeRequest) ? prefs.value.probeRequest : undefined
      const requestId = typeof request?.id === 'number' ? request.id : 0
      const requestModel = typeof request?.model === 'string' ? request.model : ''
      const answered = requestModel !== '' && isRecord(probeResults[requestModel])
        && Number(probeResults[requestModel].requestId) === requestId
      const testingModel = requestModel !== '' && requestId > 0 && !answered ? requestModel : ''
      const probeBusy = testingModel !== ''

      const update = useCallback((id, patch, message) => {
        setDirty(true)
        setNotice(message === undefined ? undefined : { kind: 'info', text: message })
        setDraft((current) => (current ?? []).map((row) => (row.id === id ? { ...row, ...patch } : row)))
      }, [])

      const toggleInput = useCallback((row, modality) => {
        let next = toggle(row.input, modality)
        if (next.length === 0) next = ['text']
        next = ['text', 'image'].filter((item) => next.includes(item))
        update(row.id, { input: next })
      }, [update])

      const toggleLevel = useCallback((row, level) => {
        const next = toggle(row.levels, level)
        next.sort((left, right) => LEVELS.indexOf(left) - LEVELS.indexOf(right))
        update(row.id, { levels: next })
      }, [update])

      const test = useCallback(async (row) => {
        if (probeBusy) return
        setNotice(undefined)
        try {
          const accepted = await forms.prefs.mutate([{
            op: 'set',
            path: ['probeRequest'],
            value: { id: Date.now(), model: row.id },
          }])
          setNotice(accepted
            ? { kind: 'info', text: t('probeRequested') }
            : { kind: 'error', text: t('probeFailed') })
        } catch (error) {
          setNotice({ kind: 'error', text: String(error?.message ?? error) })
        }
      }, [forms.prefs, probeBusy, t])

      const save = useCallback(async () => {
        if (saving || !editable) return
        setSaving(true)
        setNotice(undefined)
        const preferences = rows.map((row) => {
          const name = row.name.trim()
          const entry = { id: row.id, enabled: row.enabled }
          const initialName = (row.savedName ?? row.baseName).trim()
          if (row.savedName !== undefined || name !== initialName) entry.name = name
          if (row.savedInput !== undefined || row.input.join('\u0000') !== row.baseInput.join('\u0000')) {
            entry.input = row.input
          }
          const initialLevels = row.savedLevels !== undefined
            ? row.savedLevels
            : row.baseLevels
          const initialKey = initialLevels.join('\u0000')
          if (row.levels.length === 0) {
            if (initialKey !== '') entry.reasoning = false
          } else if (row.levels.join('\u0000') !== initialKey) {
            const levels = {}
            for (const level of row.levels) levels[level] = level
            entry.levels = levels
          }
          return entry
        })
        try {
          const accepted = await forms.prefs.mutate([
            { op: 'set', path: ['modelPreferences'], value: preferences },
            { op: 'set', path: ['syncRevision'], value: Date.now() },
          ])
          if (accepted) {
            setDirty(false)
            setNotice({ kind: 'success', text: t('saved') })
          } else {
            setNotice({ kind: 'error', text: t('saveFailed') })
          }
        } catch (error) {
          setNotice({ kind: 'error', text: String(error?.message ?? error) })
        } finally {
          setSaving(false)
        }
      }, [editable, forms.prefs, rows, saving, t])

      const resync = useCallback(async () => {
        if (syncing) return
        setSyncing(true)
        setSyncNotice(undefined)
        try {
          const accepted = await forms.prefs.mutate([{ op: 'set', path: ['syncRevision'], value: Date.now() }])
          setSyncNotice(accepted
            ? { kind: 'info', text: t('resyncRequested') }
            : { kind: 'error', text: t('saveFailed') })
        } catch (error) {
          setSyncNotice({ kind: 'error', text: String(error?.message ?? error) })
        } finally {
          setSyncing(false)
        }
      }, [forms.prefs, syncing, t])

      const status = (() => {
        if (live.status !== 'ready') return { tone: 'idle', text: t('statusLoading') }
        if (live.failure !== undefined) return { tone: 'error', text: `${t('statusFailed')}: ${live.failure.message}` }
        if (live.group !== undefined) {
          return { tone: 'ok', text: format(t, 'statusConnected', { count: modelCount }) }
        }
        return { tone: 'warn', text: t('statusDisconnected') }
      })()

      const enabledCount = rows.filter((row) => row.enabled).length

      return h('div', { style: S.page },
        h('div', { style: S.headRow },
          h('h2', { style: S.title }, t('title')),
          h('span', { style: S.pill },
            h('span', { style: S.dot(status.tone), 'aria-hidden': 'true' }),
            status.text),
          h('span', { style: S.spacer }),
          h('button', {
            type: 'button',
            style: { ...S.button, ...(syncing ? S.quiet : {}) },
            disabled: syncing,
            onClick: () => { void resync() },
          }, syncing ? t('resyncing') : t('resync'))),

        h('div', { style: S.facts },
          h('div', { style: S.fact },
            h('span', { style: S.factLabel }, t('fieldEndpoint')),
            h('span', { style: S.mono }, endpoint === '' ? '—' : endpoint)),
          h('div', { style: S.fact },
            h('span', { style: S.factLabel }, t('fieldKey')),
            h('span', { style: S.mono }, keyConfigured ? maskedText : t('keyMissing'))),
          h('div', { style: S.fact },
            h('span', { style: S.factLabel }, t('fieldSource')),
            h('span', { style: S.plain }, t('sourceValue')))),

        syncNotice !== undefined
          ? h('p', { style: syncNotice.kind === 'error' ? S.error : S.hint, role: 'status', 'aria-live': 'polite' }, syncNotice.text)
          : null,
        live.catalogError !== undefined
          ? h('p', { style: S.error }, live.catalogError)
          : null,
        live.credentialError !== undefined
          ? h('p', { style: S.error }, live.credentialError)
          : null,

        h('div', { style: S.sectionHead },
          h('h3', { style: S.sectionTitle }, t('modelsTitle')),
          h('span', { style: S.count }, format(t, 'modelsCount', { count: rows.length, enabled: enabledCount })),
          h('span', { style: S.spacer }),
          h('button', {
            type: 'button',
            style: { ...S.primary, ...((saving || !editable) ? S.quiet : {}) },
            disabled: saving || !editable,
            onClick: () => { void save() },
          }, saving ? t('saving') : t('save')),
          dirty ? h('span', { style: S.count }, t('unsaved')) : null),

        h('p', { style: S.testNote }, t('testHint')),
        !writable ? h('p', { style: S.error }, t('readOnly')) : null,

        rows.length === 0
          ? h('p', { style: S.empty }, t('noModels'))
          : h('div', { style: S.list },
            rows.map((row) => h(ModelRow, {
              key: row.id,
              row,
              t,
              editable,
              saving,
              probeBusy: probeBusy && testingModel === row.id,
              onUpdate: update,
              onToggleInput: toggleInput,
              onToggleLevel: toggleLevel,
              onTest: test,
            }))),

        notice !== undefined
          ? h('p', {
            style: notice.kind === 'error' ? S.error : S.hint,
            role: 'status',
            'aria-live': 'polite',
          }, notice.text)
          : null,

        h('div', { style: S.footer },
          h('span', { style: S.spacer }),
          h('button', {
            type: 'button',
            style: { ...S.primary, ...((saving || !editable) ? S.quiet : {}) },
            disabled: saving || !editable,
            onClick: () => { void save() },
          }, saving ? t('saving') : t('save'))))
    }

    function SectionIcon(props) {
      const size = typeof props.size === 'number' && props.size > 0 ? props.size : 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 36 36', 'aria-hidden': 'true',
        style: { display: 'block' },
      },
        h('g', { fill: 'none', strokeLinecap: 'round' },
          h('path', { d: 'M9 18a9 9 0 0 1 18 0', stroke: 'var(--dsw-alias-brand-primary)', strokeWidth: 3 }),
          h('path', { d: 'M27 18a9 9 0 0 1-18 0', stroke: 'var(--dsw-alias-label-secondary)', strokeWidth: 3 })),
        h('path', { d: 'M27 14.6 31 18l-4 3.4z', fill: 'var(--dsw-alias-brand-primary)' }),
        h('path', { d: 'M9 14.6 5 18l4 3.4z', fill: 'var(--dsw-alias-label-secondary)' }),
        h('circle', { cx: 18, cy: 18, r: 2.2, fill: 'var(--dsw-alias-brand-primary)' }))
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.credentials', 'remote.models', 'configForms'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'brainyaiclaw: dictionaries')
        const api = {
          ctx,
          t,
          forms: {
            prefs: ctx.configForms.get(OWN_NS),
            piAi: ctx.configForms.get(PI_AI_NS),
          },
        }
        ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'brainyaiclaw',
          order: 12,
          label: () => t('nav'),
          locale: NS,
          inject: () => api,
        }, ModelsPage)), 'brainyaiclaw: settings page')
        ctx.effect(() => ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: 'brainyaiclaw',
        }, SectionIcon)), 'brainyaiclaw: settings icon')
      },
    }
  },
})
