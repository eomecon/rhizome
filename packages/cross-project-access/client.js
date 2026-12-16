window.__ModuleLoader__.load({
  id: '@eomecon/dsh-cross-project-access',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'crossProjectAccess'
    const MAX_DEPTH = 64

    const zh = {
      'access.read': '只读',
      'access.write': '读写',
      'attempt.tip': '按工具调用参数统计的尝试访问',
      'other.label': '其他外部路径（{count}）',
      'git.unregistered': '未注册',
      'action.register': '注册为工作区',
      'note.remoteSkipped': '未跟踪远端执行主机上的访问',
      'note.truncated': '还有更多路径未列出',
      'fold.more': '还有 {count} 个',
      'fold.less': '收起',
      'fold.name': '跨项目访问条目',
      'dialog.title': '注册为工作区？',
      'dialog.description': '会话访问了未注册的 Git 项目 {name}（{path}）。确认后会把它添加为 DSH 工作区；当前会话的工作目录和权限不会改变。',
      'dialog.cancel': '取消',
      'dialog.confirm': '注册为工作区',
      'dialog.busy': '正在注册…',
      'error.registerFailed': '无法注册工作区。',
      'error.invalidPath': '该目录不能作为工作区。',
      'error.unavailable': '当前无法注册工作区。',
    }

    const en = {
      'access.read': 'Read',
      'access.write': 'Read-write',
      'attempt.tip': 'Attempted access from tool call arguments',
      'other.label': 'Other external paths ({count})',
      'git.unregistered': 'Unregistered',
      'action.register': 'Register as workspace',
      'note.remoteSkipped': 'Accesses on remote execution hosts are not tracked',
      'note.truncated': 'More paths are not listed',
      'fold.more': '{count} more',
      'fold.less': 'Show less',
      'fold.name': 'Cross-project access items',
      'dialog.title': 'Register as workspace?',
      'dialog.description': 'The session accessed unregistered Git project {name} ({path}). Confirming adds it as a DSH workspace; this session’s working directory and permissions stay unchanged.',
      'dialog.cancel': 'Cancel',
      'dialog.confirm': 'Register as workspace',
      'dialog.busy': 'Registering…',
      'error.registerFailed': 'Could not register the workspace.',
      'error.invalidPath': 'This directory cannot be used as a workspace.',
      'error.unavailable': 'Workspace registration is currently unavailable.',
    }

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

    function useStore(store, selector) {
      const [, forceRender] = React.useState(0)
      React.useEffect(() => store.subscribe(() => forceRender((count) => count + 1)), [store])
      const value = selector ? selector(store.get()) : store.get()
      return value
    }

    function detectPlatform(value) {
      if (typeof value !== 'string') return 'posix'
      return /^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\') ? 'win32' : 'posix'
    }

    function normalizeAbsolute(input) {
      if (typeof input !== 'string' || input.length === 0) return input
      if (detectPlatform(input) === 'posix') {
        if (!input.startsWith('/')) return input
        const segments = []
        for (const segment of input.split('/')) {
          if (segment === '' || segment === '.') continue
          if (segment === '..') {
            if (segments.length > 0) segments.pop()
            continue
          }
          segments.push(segment)
        }
        return '/' + segments.join('/')
      }
      const value = input.replace(/\//g, '\\')
      let prefix
      let rest
      const drive = /^([A-Za-z]):\\/.exec(value)
      if (drive) {
        prefix = drive[1].toUpperCase() + ':\\'
        rest = value.slice(3)
      } else if (value.startsWith('\\\\')) {
        const parts = value.slice(2).split('\\')
        const server = parts.shift() ?? ''
        const share = parts.shift() ?? ''
        if (server === '' || share === '') return input
        prefix = '\\\\' + server + '\\' + share + '\\'
        rest = parts.join('\\')
      } else {
        return input
      }
      const segments = []
      for (const segment of rest.split('\\')) {
        if (segment === '' || segment === '.') continue
        if (segment === '..') {
          if (segments.length > 0) segments.pop()
          continue
        }
        segments.push(segment)
      }
      return prefix + segments.join('\\')
    }

    function parentOf(input) {
      const value = normalizeAbsolute(input)
      if (typeof value !== 'string' || value.length === 0) return value
      if (detectPlatform(value) === 'posix') {
        if (value === '/') return '/'
        const index = value.lastIndexOf('/')
        return index <= 0 ? '/' : value.slice(0, index)
      }
      if (/^[A-Za-z]:\\$/.test(value)) return value
      if (value.startsWith('\\\\')) {
        const match = /^(\\\\[^\\]+\\[^\\]+\\)(.*)$/.exec(value)
        if (match && match[2] === '') return value
      }
      const index = value.lastIndexOf('\\')
      if (index < 0) return value
      const parent = value.slice(0, index)
      if (/^[A-Za-z]:$/.test(parent)) return parent + '\\'
      if (parent === '') return value
      return parent
    }

    function pathKey(input, platform) {
      const normalized = normalizeAbsolute(input)
      const resolved = platform ?? detectPlatform(normalized)
      return resolved === 'win32' ? normalized.toLowerCase() : normalized
    }

    function isWithin(root, target, platform) {
      const rootNorm = normalizeAbsolute(root)
      const targetNorm = normalizeAbsolute(target)
      if (typeof rootNorm !== 'string' || typeof targetNorm !== 'string') return false
      if (rootNorm.length === 0 || targetNorm.length === 0) return false
      const resolved = platform ?? detectPlatform(rootNorm)
      const sep = resolved === 'win32' ? '\\' : '/'
      const r = pathKey(rootNorm, resolved)
      const t = pathKey(targetNorm, resolved)
      const prefix = r.endsWith(sep) ? r : r + sep
      return t === r || t.startsWith(prefix)
    }

    function joinChild(directory, name) {
      const sep = detectPlatform(directory) === 'win32' ? '\\' : '/'
      const base = normalizeAbsolute(directory)
      return normalizeAbsolute(base.endsWith(sep) ? base + name : base + sep + name)
    }

    function baseName(input) {
      const value = normalizeAbsolute(input)
      if (typeof value !== 'string' || value.length === 0) return ''
      const sep = detectPlatform(value) === 'win32' ? '\\' : '/'
      const trimmed = value.length > 1 && value.endsWith(sep) ? value.slice(0, -1) : value
      const index = trimmed.lastIndexOf(sep)
      return index >= 0 ? trimmed.slice(index + 1) : trimmed
    }

    function abbreviatePath(input, home) {
      const normalized = normalizeAbsolute(input)
      if (typeof normalized !== 'string' || normalized.length === 0) return ''
      if (typeof home !== 'string' || home.length === 0) return normalized
      const homeNorm = normalizeAbsolute(home)
      if (!isWithin(homeNorm, normalized)) return normalized
      const rest = normalized.slice(homeNorm.length)
      return rest === '' ? '~' : '~' + rest
    }

    function matchWorkspace(input, workspaces, currentWorkspaceId, platform) {
      if (!Array.isArray(workspaces)) return undefined
      const resolved = platform ?? detectPlatform(input)
      let best
      let bestLength = -1
      for (const workspace of workspaces) {
        if (!workspace || workspace.workspaceId === currentWorkspaceId) continue
        if (typeof workspace.path !== 'string') continue
        if (!isWithin(workspace.path, input, resolved)) continue
        const length = pathKey(workspace.path, resolved).length
        if (length > bestLength) {
          best = workspace
          bestLength = length
        }
      }
      return best
    }

    const __testing = {
      normalizeAbsolute,
      parentOf,
      isWithin,
      pathKey,
      matchWorkspace,
      abbreviatePath,
      createStore,
    }

    return {
      inject: ['slots', 'locale', 'sessions', 'workspaces', 'remote'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'cross-project-access.locale')
      },
      __testing,
    }
  },
})
