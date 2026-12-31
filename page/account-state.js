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

  // 供应商没有给出额度窗口本身不是读取失败。只有明确的账号/认证/网络/接口错误才保留提示。
  const accountFailurePattern =
    /expired|revok|invalid[ _-]?(?:token|grant|session|key|auth)|unauthori[sz]ed|not (?:signed in|logged in)|sign[ -]?in again|re-?login|authentication|auth(?:orization)? (?:failed|error|denied)|refresh token|token endpoint|console token|add one to this account|needs? (?:a|an|the)? ?.*(?:token|key|credential)|missing (?:a )?(?:token|key|credential)|could not be read|can't be read|cannot be read|failed to read|read failed|unreadable|401|403|429|timeout|timed out|network|fetch failed|socket|ECONN|ETIMEDOUT|ENOTFOUND|HTTP \d{3}|server error|bad gateway|service unavailable|rate limit|console session|error \d{3,6}|code[:= ]+\d{3,6}|abort(?:ed|error)?|登录(?:已)?(?:失效|过期|失败|超时)|会话(?:已)?(?:失效|过期|失败|超时)|认证(?:失败|错误|失效|过期)|授权(?:失败|错误|失效|过期)|令牌(?:失效|过期|错误)|超时|网络(?:失败|错误|不可用)|请求失败|无法连接|服务不可用|读取失败|无法读取/i

  function isRealFailure(account) {
    const error = errorText(account)
    if (!error) return false
    if (account?.signIn === "expired") return true
    if (account?.status === "expired" || account?.status === "error") return true
    return accountFailurePattern.test(error)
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
