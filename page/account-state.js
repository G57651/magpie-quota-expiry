(() => {
  const QE = (window.QE = window.QE || {})

  const windowsOf = (account) =>
    account && typeof account === "object" && Array.isArray(account.windows)
      ? account.windows.filter((window) => window && typeof window === "object")
      : []

  const errorText = (account) => {
    const value = account?.error
    return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim()
  }

  // 只有登录失效、令牌/会话过期、认证失败这类账号自身问题才算读取失败。
  // 只是没取到额度信息（缺可选控制台令牌、超时、网络或接口错误）不算失败，
  // 没有额度窗口时直接隐藏。
  const signInFailurePattern =
    /sign[ -]?in (?:again|has expired|expired)|re-?login|login required|not (?:signed|logged) in|(?:sign[ -]?in|signin|session|login)[^.;]{0,30}\b(?:expired|revoked|ended|gone|invalid|refused|rejected)\b|(?:expired|revoked|invalid|refused)[^.;]{0,20}\b(?:sign[ -]?in|session|token|grant|credentials?)\b|invalid[ _-]?(?:grant|token|refresh[ _-]?token|session|credentials?)|refresh token|authorization grant|unauthori[sz]ed|the console ended this session|登录(?:已)?(?:失效|过期)|未登录|重新登录|会话(?:已)?(?:失效|过期|结束)|认证(?:失败|已失效|过期)|授权(?:失败|已失效|过期)|令牌(?:已)?(?:失效|过期)/i

  // 明确说“登录仍保留”的接口报错（例如 401 但没有 invalid_token）不是登录失效。
  const signInKeptPattern = /sign[ -]?in (?:is|was|remains) kept/i

  function isRealFailure(account) {
    const error = errorText(account)
    if (!error) return false
    if (account?.signIn === "expired" || account?.status === "expired") return true
    if (signInKeptPattern.test(error)) return false
    return signInFailurePattern.test(error)
  }

  function hasWindows(account) {
    return windowsOf(account).length > 0
  }

  function isHiddenNoWindow(account) {
    return !hasWindows(account) && !isRealFailure(account)
  }

  function visibleAccounts(accounts) {
    return Array.isArray(accounts) ? accounts.filter((account) => !isHiddenNoWindow(account)) : []
  }

  QE.accountState = { hasWindows, isRealFailure, isHiddenNoWindow, visibleAccounts, windowsOf }
})()
