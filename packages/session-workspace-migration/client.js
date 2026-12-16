window.__ModuleLoader__.load({
  id: '@eomecon/dsh-session-workspace-migration',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'sessionWorkspaceMigration'
    const RESULT_PREFIX = 'MigrateResult:'

    const en = {
      'menu.migrate': 'Move to another workspace',
      'menu.migrateActive': 'Stop the running session to move it',
      'dialog.title': 'Move session to another workspace',
      'dialog.description': 'Creates a new session in the target workspace with the complete history, then archives the original session.',
      'dialog.source': 'Session',
      'dialog.target': 'Target workspace',
      'dialog.cancel': 'Cancel',
      'dialog.confirm': 'Move session',
      'dialog.openNew': 'Open new session',
      'dialog.newSessionId': 'New session',
      'dialog.busy': 'Moving session…',
      'dialog.close': 'Close',
      'toast.migrated': 'Session moved and original archived:',
      'error.TARGET_REQUIRED': 'No target workspace was specified.',
      'error.TARGET_NOT_FOUND': 'The target workspace no longer exists.',
      'error.SAME_WORKSPACE': 'The session already belongs to that workspace.',
      'error.TARGET_MISSING_DIR': 'The target workspace directory is missing on this host.',
      'error.UNSUPPORTED_ORIGIN': 'Only ordinary sessions can be moved.',
      'error.SESSION_ACTIVE': 'Stop the session’s running work before moving it.',
      'error.SESSION_ACTIVE_DETAIL': 'Active work:',
      'error.BLANK_SESSION': 'A session with no messages cannot be moved. Send a message first.',
      'error.FORK_FAILED': 'Could not create the migrated session.',
      'error.ATTACH_FAILED': 'The new session was created but could not be added to the target workspace.',
      'error.ARCHIVE_FAILED': 'The new session was added to the target workspace, but the original session could not be archived.',
      'error.OPEN_FAILED': 'The migration finished, but the new session could not be opened.',
      'error.REQUEST_FAILED': 'The host rejected the request. Check permissions and whether the session still exists.',
      'error.COMMAND_MISSING': 'The migration command is unavailable.',
      'error.FAILED': 'Could not move the session.',
      'activity.turn': 'conversation turn',
      'activity.job': 'background job',
      'activity.subagent': 'subagent',
      'activity.schedule': 'scheduled task',
    }

    const zh = {
      'menu.migrate': '迁移到其他工作区',
      'menu.migrateActive': '请先停止运行中的会话再迁移',
      'dialog.title': '迁移会话到其他工作区',
      'dialog.description': '在目标工作区创建一条继承完整历史的新会话，并自动归档原会话。',
      'dialog.source': '源会话',
      'dialog.target': '目标工作区',
      'dialog.cancel': '取消',
      'dialog.confirm': '迁移会话',
      'dialog.openNew': '打开新会话',
      'dialog.newSessionId': '新会话',
      'dialog.busy': '正在迁移会话…',
      'dialog.close': '关闭',
      'toast.migrated': '会话已迁移，原会话已归档：',
      'error.TARGET_REQUIRED': '没有指定目标工作区。',
      'error.TARGET_NOT_FOUND': '目标工作区已不存在。',
      'error.SAME_WORKSPACE': '会话已经属于该工作区。',
      'error.TARGET_MISSING_DIR': '目标工作区目录在当前主机上不存在。',
      'error.UNSUPPORTED_ORIGIN': '只能迁移普通会话。',
      'error.SESSION_ACTIVE': '会话仍有正在运行的工作，请先停止后再迁移。',
      'error.SESSION_ACTIVE_DETAIL': '正在运行：',
      'error.BLANK_SESSION': '空白会话无法迁移，请先发送一条消息。',
      'error.FORK_FAILED': '无法创建迁移后的会话。',
      'error.ATTACH_FAILED': '新会话已创建，但无法加入目标工作区。',
      'error.ARCHIVE_FAILED': '新会话已加入目标工作区，但原会话无法归档。',
      'error.OPEN_FAILED': '迁移已完成，但无法打开新会话。',
      'error.REQUEST_FAILED': '主机拒绝了请求，请检查权限以及会话是否仍然存在。',
      'error.COMMAND_MISSING': '迁移命令不可用。',
      'error.FAILED': '无法迁移会话。',
      'activity.turn': '主回合',
      'activity.job': '后台任务',
      'activity.subagent': '子代理',
      'activity.schedule': '定时任务',
    }

    const KNOWN_ERRORS = new Set([
      'TARGET_REQUIRED', 'TARGET_NOT_FOUND', 'SAME_WORKSPACE', 'TARGET_MISSING_DIR',
      'UNSUPPORTED_ORIGIN', 'SESSION_ACTIVE', 'BLANK_SESSION', 'FORK_FAILED',
      'ATTACH_FAILED', 'ARCHIVE_FAILED', 'OPEN_FAILED', 'REQUEST_FAILED',
      'COMMAND_MISSING', 'FAILED',
    ])
    const KNOWN_ACTIVITIES = new Set(['turn', 'job', 'subagent', 'schedule'])

    const CSS = `
.dsh-swm-root {
  pointer-events: auto;
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: max(24px, var(--dsh-frame-overlay-top, 24px)) 24px;
}
.dsh-swm-mask {
  position: absolute;
  inset: var(--dsh-frame-chrome-top, 0px) 0 0;
  backdrop-filter: var(--dsw-mask-blur);
}
.dsh-swm-dialog {
  box-sizing: border-box;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 0;
  width: min(420px, 100%);
  max-height: 100%;
  padding: 0 0 24px;
  overflow: hidden;
  border-radius: var(--dsw-radius-panel);
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: var(--dsw-elevation-prominent);
  color: var(--dsw-alias-label-primary);
  animation: dsh-swm-enter 160ms ease;
}
.dsh-swm-dialog:focus { outline: none; }
.dsh-swm-mask::after {
  content: '';
  position: absolute;
  inset: 0;
  background: var(--dsw-alias-bg-mask-1);
  animation: dsh-swm-enter 160ms ease;
}
@keyframes dsh-swm-enter {
  from { opacity: 0; }
  to { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-swm-mask::after, .dsh-swm-dialog { animation: none; }
}
.dsh-swm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 22px 24px 12px;
}
.dsh-swm-title {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
  font-weight: 500;
}
.dsh-swm-close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  cursor: pointer;
  color: var(--dsw-alias-label-secondary);
  font-size: 20px;
  line-height: 20px;
}
.dsh-swm-close:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-swm-close:disabled { cursor: not-allowed; opacity: 0.4; }
.dsh-swm-description {
  margin: 0;
  padding: 0 24px;
  font-size: 14px;
  line-height: 22px;
  color: var(--dsw-alias-label-primary);
}
.dsh-swm-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  margin-top: 20px;
  padding: 0 24px;
}
.dsh-swm-label {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
}
.dsh-swm-source {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}
.dsh-swm-source-title {
  font-size: 14px;
  line-height: 22px;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.dsh-swm-source-ws {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
}
.dsh-swm-options {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 240px;
  overflow: auto;
  margin: 0 -8px;
}
.dsh-swm-option {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px;
  border-radius: var(--dsw-radius-sm);
  cursor: pointer;
}
.dsh-swm-option:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-swm-option-selected { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-swm-option input[type="radio"] {
  margin: 3px 0 0;
  accent-color: var(--dsw-alias-state-business-primary);
}
.dsh-swm-option-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.dsh-swm-option-title {
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 20px;
  overflow-wrap: anywhere;
}
.dsh-swm-option-path {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
  overflow-wrap: anywhere;
}
.dsh-swm-error {
  color: var(--dsw-alias-state-error-primary);
  font-size: 13px;
  line-height: 20px;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.dsh-swm-busy {
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 20px;
}
.dsh-swm-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
  padding: 0 24px;
}
.dsh-swm-button {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 36px;
  padding: 0 14px;
  border: none;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  font: inherit;
  font-size: 14px;
  line-height: 22px;
}
.dsh-swm-button:disabled { cursor: not-allowed; opacity: 0.4; }
.dsh-swm-primary {
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
}
.dsh-swm-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
.dsh-swm-outline {
  box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsh-button-outline-color, var(--dsw-alias-border-l3));
}
.dsh-swm-outline:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
`

    function createStore(initial) {
      let value = initial
      const listeners = new Set()
      return {
        get() { return value },
        set(next) {
          value = next
          for (const listener of Array.from(listeners)) listener()
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    }

    function useStore(store) {
      const [, forceRender] = React.useState(0)
      React.useEffect(() => store.subscribe(() => forceRender(count => count + 1)), [store])
      return store.get()
    }

    function parsePayload(text) {
      if (typeof text !== 'string') return null
      const index = text.lastIndexOf(RESULT_PREFIX)
      if (index < 0) return null
      try {
        const value = JSON.parse(text.slice(index + RESULT_PREFIX.length))
        return value !== null && typeof value === 'object' ? value : null
      } catch {
        return null
      }
    }

    function MigrationDialog(props) {
      const { request, dialog, migrate, refreshSessions, openSession, notify, t } = props
      const [selected, setSelected] = React.useState(
        request.targets.length === 1 ? request.targets[0].workspaceId : '',
      )
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(null)
      const [partialSessionId, setPartialSessionId] = React.useState(null)
      const modalRef = React.useRef(null)
      const previousFocus = React.useRef(null)

      const close = React.useCallback(() => {
        if (!busy) dialog.set(null)
      }, [busy, dialog])

      React.useEffect(() => {
        previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
        if (modalRef.current !== null) modalRef.current.focus()
        return () => {
          const previous = previousFocus.current
          if (previous !== null && previous.isConnected && typeof previous.focus === 'function') {
            previous.focus()
          }
        }
      }, [])

      React.useEffect(() => {
        const onKeyDown = (event) => {
          if (event.key === 'Escape' && !busy) {
            event.preventDefault()
            event.stopPropagation()
            dialog.set(null)
            return
          }
          if (event.key !== 'Tab') return
          const root = modalRef.current
          if (root === null) return
          const focusable = Array.from(
            root.querySelectorAll('button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])'),
          )
          if (focusable.length === 0) {
            event.preventDefault()
            root.focus()
            return
          }
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => document.removeEventListener('keydown', onKeyDown, true)
      }, [busy, dialog])

      const confirm = React.useCallback(async () => {
        if (busy || selected === '' || partialSessionId !== null) return
        setBusy(true)
        setError(null)
        try {
          const outcome = await migrate(request.sessionId, selected)
          if (!outcome.ok) {
            setBusy(false)
            const message = outcome.sessionId === undefined
              ? outcome.message
              : `${outcome.message}\n${t('dialog.newSessionId')}: ${outcome.sessionId}`
            setError(message)
            if (outcome.sessionId !== undefined) {
              setPartialSessionId(outcome.sessionId)
              try {
                await refreshSessions()
              } catch {
                // The partial result message still names the created session.
              }
            }
            return
          }
          try {
            await refreshSessions()
          } catch {
            // The new session is already durable; navigation still attempts to open it.
          }
          const opened = openSession(outcome.sessionId)
          if (!opened) {
            setBusy(false)
            setPartialSessionId(outcome.sessionId)
            setError(`${t('error.OPEN_FAILED')}\n${t('dialog.newSessionId')}: ${outcome.sessionId}`)
            return
          }
          dialog.set(null)
          notify(`${t('toast.migrated')} ${outcome.workspaceTitle ?? ''}`.trim())
        } catch (reason) {
          setBusy(false)
          setError(reason instanceof Error ? reason.message : String(reason))
        }
      }, [busy, selected, partialSessionId, migrate, request.sessionId, dialog, notify, t, refreshSessions, openSession])

      return h(React.Fragment, null,
        h('style', { key: 'style' }, CSS),
        h('div', { className: 'dsh-swm-root', role: 'presentation' },
          h('div', {
            className: 'dsh-swm-mask',
            'aria-hidden': true,
            onClick: close,
          }),
          h('div', {
            ref: modalRef,
            tabIndex: -1,
            className: 'dsh-swm-dialog',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': 'dsh-swm-title',
          },
          h('div', { className: 'dsh-swm-header' },
            h('h2', { id: 'dsh-swm-title', className: 'dsh-swm-title' }, t('dialog.title')),
            h('button', {
              type: 'button',
              className: 'dsh-swm-close',
              'aria-label': t('dialog.close'),
              disabled: busy,
              onClick: close,
            }, h('svg', {
              width: 14,
              height: 14,
              viewBox: '0 0 16 16',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 1.5,
              strokeLinecap: 'round',
              'aria-hidden': true,
            }, h('path', { d: 'M4 4L12 12M12 4L4 12' }))),
          ),
          h('p', { className: 'dsh-swm-description' }, t('dialog.description')),
          h('div', { className: 'dsh-swm-body' },
            h('div', { className: 'dsh-swm-source' },
              h('span', { className: 'dsh-swm-label' }, t('dialog.source')),
              h('span', { className: 'dsh-swm-source-title' }, request.displayTitle),
              request.sourceWorkspaceTitle === undefined
                ? null
                : h('span', { className: 'dsh-swm-source-ws' }, request.sourceWorkspaceTitle),
            ),
            h('div', { className: 'dsh-swm-label' }, t('dialog.target')),
            h('div', {
              className: 'dsh-swm-options',
              role: 'radiogroup',
              'aria-label': t('dialog.target'),
            }, request.targets.map(target => h('label', {
              key: target.workspaceId,
              className: 'dsh-swm-option' + (selected === target.workspaceId ? ' dsh-swm-option-selected' : ''),
            },
            h('input', {
              type: 'radio',
              name: 'dsh-swm-target',
              value: target.workspaceId,
              checked: selected === target.workspaceId,
              disabled: busy,
              onChange: () => {
                setSelected(target.workspaceId)
                setError(null)
              },
            }),
            h('span', { className: 'dsh-swm-option-text' },
              h('span', { className: 'dsh-swm-option-title' }, target.title),
              h('span', { className: 'dsh-swm-option-path' }, target.path),
            )))),
            error === null ? null : h('div', { className: 'dsh-swm-error', role: 'alert' }, error),
            busy ? h('div', { className: 'dsh-swm-busy', role: 'status' }, t('dialog.busy')) : null,
          ),
          h('div', { className: 'dsh-swm-footer' },
            h('button', {
              type: 'button',
              className: 'dsh-swm-button dsh-swm-outline',
              disabled: busy,
              onClick: close,
            }, partialSessionId !== null ? t('dialog.close') : t('dialog.cancel')),
            partialSessionId === null
              ? h('button', {
                type: 'button',
                className: 'dsh-swm-button dsh-swm-primary',
                disabled: busy || selected === '',
                onClick: confirm,
              }, t('dialog.confirm'))
              : h('button', {
                type: 'button',
                className: 'dsh-swm-button dsh-swm-primary',
                disabled: busy,
                onClick: () => {
                  if (openSession(partialSessionId)) dialog.set(null)
                  else setError(t('error.OPEN_FAILED'))
                },
              }, t('dialog.openNew')),
          )),
        ),
      )
    }

    function MigrationOverlay(props) {
      const request = useStore(props.dialog)
      if (request === null) return null
      return h(MigrationDialog, { key: request.key, ...props, request })
    }

    function MoveWorkspaceIcon() {
      return h('svg', {
        width: 14,
        height: 14,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.2 1.5h4.8A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z' }),
      h('path', { d: 'M5.5 9h5M8.5 7l2 2-2 2' }))
    }

    return {
      inject: ['slots', 'locale', 'contextMenus', 'workspaces', 'sessions', 'remote', 'remote.commands'],
      apply(ctx) {
        const dictionary = { en, zh }
        const t = ctx.locale.bind(NS)
        const dialog = createStore(null)
        let dialogSeq = 0

        ctx.effect(() => ctx.locale.register(NS, dictionary), 'session-workspace-migration.locale')

        const migrate = async (sourceSessionId, workspaceId) => {
          const response = await ctx.remote.commands.execute(
            sourceSessionId,
            `/migrate-workspace ${workspaceId}`,
            [],
          )
          if (!response.ok) {
            return { ok: false, code: 'REQUEST_FAILED', message: t('error.REQUEST_FAILED') }
          }
          const execution = response.value
          if (execution === undefined) {
            return { ok: false, message: t('error.COMMAND_MISSING') }
          }
          const result = execution.result
          const payload = parsePayload(result.text)
          if (result.kind === 'success') {
            if (payload !== null && payload.ok === true && typeof payload.sessionId === 'string') {
              return {
                ok: true,
                sessionId: payload.sessionId,
                ...(typeof payload.workspaceTitle === 'string' ? { workspaceTitle: payload.workspaceTitle } : {}),
              }
            }
            return { ok: false, message: t('error.FAILED') }
          }
          const code = payload !== null && typeof payload.code === 'string' ? payload.code : 'FAILED'
          let message = KNOWN_ERRORS.has(code) ? t('error.' + code) : t('error.FAILED')
          if (code === 'SESSION_ACTIVE' && payload !== null && Array.isArray(payload.activity)
            && payload.activity.length > 0) {
            const kinds = payload.activity.map(kind =>
              KNOWN_ACTIVITIES.has(kind) ? t('activity.' + kind) : String(kind))
            message = `${message} ${t('error.SESSION_ACTIVE_DETAIL')} ${kinds.join(', ')}`
          }
          const sessionId = payload !== null && typeof payload.sessionId === 'string'
            ? payload.sessionId
            : undefined
          const workspaceTitle = payload !== null && typeof payload.workspaceTitle === 'string'
            ? payload.workspaceTitle
            : undefined
          return {
            ok: false,
            code,
            message,
            ...(sessionId === undefined ? {} : { sessionId }),
            ...(workspaceTitle === undefined ? {} : { workspaceTitle }),
          }
        }

        ctx.slots.inject('contextMenu.icon', () => ctx.slots.register({
          name: 'contextMenu.icon',
          key: 'sessionWorkspaceMigration.move',
        }, MoveWorkspaceIcon))

        ctx.effect(() => ctx.contextMenus.register({
          id: 'session.migrateWorkspace',
          target: 'session',
          order: 350,
          observe: () => [ctx.workspaces.list, ctx.sessions.list, ctx.locale],
          resolve: (target) => {
            const snapshot = ctx.workspaces.list.getSnapshot()
            if (snapshot.archivedSessionIds.includes(target.sessionId)) return []
            const summary = ctx.sessions.list.getSnapshot().byId[target.sessionId]
            if (summary !== undefined && (summary.blank || summary.origin === 'subagent' || summary.origin === 'side')) {
              return []
            }
            const source = snapshot.items.find(item => item.sessionIds.includes(target.sessionId))
            const targets = snapshot.items
              .filter(item => item.workspaceId !== source?.workspaceId)
              .map(item => ({ workspaceId: item.workspaceId, title: item.title, path: item.path }))
            if (targets.length === 0) return []
            if (summary?.running === true) {
              return [{
                id: 'migrate-workspace',
                label: t('menu.migrateActive'),
                icon: { key: 'sessionWorkspaceMigration.move' },
                disabled: true,
              }]
            }
            return [{
              id: 'migrate-workspace',
              label: t('menu.migrate'),
              icon: { key: 'sessionWorkspaceMigration.move' },
              run: () => {
                dialog.set({
                  key: `${target.sessionId}:${++dialogSeq}`,
                  sessionId: target.sessionId,
                  displayTitle: target.displayTitle,
                  sourceWorkspaceTitle: source?.title,
                  targets,
                })
              },
            }]
          },
        }), 'session-workspace-migration.menu')

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'session-workspace-migration.dialog',
          locale: NS,
          inject: () => ({
            dialog,
            migrate,
            refreshSessions: () => ctx.sessions.refresh(),
            openSession: (sessionId) => {
              const uiWorkspace = ctx.get('uiWorkspace')
              if (uiWorkspace === undefined) return false
              try {
                uiWorkspace.openSession(sessionId)
                return true
              } catch {
                return false
              }
            },
            notify: (text) => {
              try {
                ctx.contextMenus.notify(text, true)
              } catch {
                // A toast failure must not turn a completed migration into an error.
              }
            },
          }),
        }, MigrationOverlay))
      },
    }
  },
})
