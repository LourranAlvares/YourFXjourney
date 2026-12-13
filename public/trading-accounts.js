/* Keep the original workspace at the root so existing data and cloud revisions stay compatible. */
const tradingAccountsLimit = 3;
const tradingAccountPrimary = "primary";
let tradingAccountId = tradingAccountPrimary;
let tradingAccountsState = null;

function tradingAccountStorageKey() {
  return CLOUD_BOOT ? "elitex-workspace:" + eliteCloud.user.id : "yfx1";
}
function tradingAccountDirectory(data) {
  const { tradingAccounts, ...primary } = data;
  return [
    { id: tradingAccountPrimary, name: tradingAccounts?.primaryName || "Conta principal", data: primary },
    ...(tradingAccounts?.additional || []),
  ];
}
function tradingAccountPack(next = S, directory = tradingAccountsState) {
  const { tradingAccounts: _metadata, ...data } = next;
  if (!directory) return data;
  const accounts = directory.map((account) => account.id === tradingAccountId ? { ...account, data } : account);
  const [primary, ...additional] = accounts;
  if (!additional.length && primary.name === "Conta principal") return primary.data;
  return { ...primary.data, tradingAccounts: { primaryName: primary.name, additional } };
}
function tradingAccountCurrent() {
  return tradingAccountsState?.find((account) => account.id === tradingAccountId);
}
function tradingAccountLoad(data, preferred) {
  const key = tradingAccountStorageKey();
  if (preferred === undefined) {
    try { preferred = sessionStorage.getItem(key + ":trading-account"); } catch {}
  }
  tradingAccountsState = tradingAccountDirectory(data);
  const account = tradingAccountsState.find(({ id }) => id === preferred) || tradingAccountsState[0];
  tradingAccountId = account.id;
  K = account.id === tradingAccountPrimary ? key : key + ":" + account.id;
  S = { ...eliteCloudDefault(), ...account.data };
  try { sessionStorage.setItem(key + ":trading-account", account.id); } catch {}
}
function tradingAccountSelect(id) {
  if (id === tradingAccountId) return true;
  if (!tradingAccountsState.some((account) => account.id === id)) return false;
  if (!planDraftCapture()) return false;
  tradingAccountLoad(tradingAccountPack(), id);
  F = { from: "", to: "", sym: "", strat: "" };
  cm = new Date();
  selDay = null;
  cur = null;
  shotGeneration++;
  diaryPeriod = "all";
  diaryDate = "";
  diaryPage = 0;
  rangePreset = "all";
  eliteDashSession = "";
  riskCalculator = { base: "", percent: "", manualBase: false };
  R();
  return true;
}

function tradingAccountImportBackup(backup) {
  if (!backup || typeof backup !== "object" || Array.isArray(backup))
    throw Error("Backup inválido.");
  const data = { ...eliteCloudDefault(), ...backup };
  const accounts = tradingAccountDirectory(data);
  if (accounts.length > tradingAccountsLimit || accounts.some((account) =>
    typeof account.name !== "string" || !account.name.trim() || account.name.length > 60 ||
    !Array.isArray(account.data?.trades) || !Array.isArray(account.data?.strats) ||
    !account.data.reviews || typeof account.data.reviews !== "object" || Array.isArray(account.data.reviews)))
    throw Error("Backup inválido.");
  if (!data.tradingAccounts) {
    persistState(data);
    S = data;
  } else {
    if (CLOUD_BOOT) eliteCloudPersist(data);
    else localStorage.setItem(tradingAccountStorageKey(), JSON.stringify(data));
    tradingAccountLoad(data, tradingAccountId);
  }
  planDraftSaved();
  R();
}

function tradingAccountsDialog() {
  const directory = tradingAccountDirectory(tradingAccountPack());
  const dialog = growthDialog("Contas", `
    <div class="trading-account-list">${directory.map((account) => {
      const current = account.id === tradingAccountId;
      return `<div class="trading-account-row">
        <div><strong>${esc(account.name)}</strong><small>${esc(account.data.currency || "Moeda a definir")}${current ? " · Conta ativa" : ""}</small></div>
        <button type="button" class="b s" data-select-account="${esc(account.id)}" ${current ? "disabled" : ""} aria-label="Abrir ${esc(account.name)}">Abrir</button>
        <button type="button" class="b s" data-rename-account="${esc(account.id)}" aria-label="Renomear ${esc(account.name)}">Renomear</button>
      </div>`;
    }).join("")}</div>
    <div class="row trading-account-actions">
      ${directory.length < tradingAccountsLimit ? '<button type="button" class="b" onclick="tradingAccountForm()">Nova conta</button>' : "<small>3 de 3 contas</small>"}
      <button type="button" class="b s" onclick="tradingAccountReport()">Resultados consolidados</button>
    </div>`);
  const status = dialog.querySelector('[role="status"]');
  for (const button of dialog.querySelectorAll("[data-select-account]")) {
    button.onclick = () => {
      if (tradingAccountSelect(button.dataset.selectAccount)) dialog.close();
      else status.textContent = "Revise o rascunho do Trading Plan antes de trocar de conta.";
    };
  }
  for (const button of dialog.querySelectorAll("[data-rename-account]"))
    button.onclick = () => tradingAccountForm(button.dataset.renameAccount);
}
function tradingAccountForm(id) {
  const account = tradingAccountsState.find((item) => item.id === id);
  if (!account && tradingAccountsState.length >= tradingAccountsLimit) return;
  const dialog = growthDialog(account ? "Renomear conta" : "Nova conta", `
    <form class="community-form">
      <label>Nome da conta<input name="name" required maxlength="60" value="${esc(account?.name || "")}" placeholder="Ex. Mesa Forex ou B3"></label>
      ${account ? "" : `<label>Moeda da conta<select name="currency" required><option value="">Selecione</option>
        ${ACCOUNT_CURRENCIES.map(([code]) => `<option value="${code}">${code}</option>`).join("")}</select></label>`}
      <div class="row"><button type="submit" class="b">${account ? "Salvar nome" : "Criar conta"}</button>
        <button type="button" class="b s" onclick="tradingAccountsDialog()">Voltar</button></div>
      <p class="community-form-status" role="status"></p>
    </form>`);
  const form = dialog.querySelector("form");
  form.onsubmit = (event) => {
    event.preventDefault();
    communityFormSubmit(form, async () => {
      const name = form.elements.name.value.trim();
      if (!name) throw Error("Informe o nome da conta.");
      if (!planDraftCapture()) throw Error("Revise o rascunho do Trading Plan antes de continuar.");
      const directory = tradingAccountDirectory(tradingAccountPack());
      if (directory.some((item) => item.id !== id && item.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR")))
        throw Error("Já existe uma conta com esse nome.");
      if (account) {
        directory.find((item) => item.id === id).name = name;
      } else {
        if (directory.length >= tradingAccountsLimit) throw Error("Você já tem três contas.");
        const currency = form.elements.currency.value;
        if (!ACCOUNT_CURRENCIES.some(([code]) => code === currency)) throw Error("Selecione a moeda da conta.");
        const profile = taProfile();
        directory.push({ id: crypto.randomUUID(), name, data: {
          ...eliteCloudDefault(), currency,
          assistantProfile: { name: profile.name, timezone: profile.timezone },
        } });
      }
      persistState(S, directory);
      tradingAccountsState = directory;
      R();
      tradingAccountsDialog();
    });
  };
}

function tradingAccountReportMetrics(directory, from, to) {
  const currencies = new Map();
  let count = 0, wins = 0, knownR = 0, totalR = 0;
  const accounts = directory.map((account) => {
    const trades = account.data.trades.filter((trade) =>
      trade.status !== "open" && typeof trade.close === "string" && insDate(day(trade)) &&
      Number.isFinite(trade.pnl) && (!from || day(trade) >= from) && (!to || day(trade) <= to));
    const net = trades.reduce((sum, trade) => sum + trade.pnl, 0);
    const currency = typeof account.data.currency === "string" ? account.data.currency.toUpperCase() : "";
    if (trades.length && /^[A-Z]{3}$/.test(currency))
      currencies.set(currency, (currencies.get(currency) || 0) + net);
    count += trades.length;
    wins += trades.filter((trade) => tradeOutcome(trade) > 0).length;
    for (const trade of trades) {
      const result = realizedTradeR(trade);
      if (result.value === null || (result.source === "price" && account.data.riskReturn?.includePrices === false)) continue;
      knownR++;
      totalR += result.value;
    }
    return { name: account.name, count: trades.length, net, currency };
  });
  return { accounts, currencies, count, wins, knownR, totalR };
}
function tradingAccountReport() {
  const dialog = growthDialog("Resultados consolidados", `
    <div class="row trading-account-actions">
      <label>De <input type="date" data-account-from></label>
      <label>Até <input type="date" data-account-to></label>
      <button type="button" class="b s" onclick="tradingAccountsDialog()">Voltar para Contas</button>
    </div>
    <div class="trading-account-report" aria-live="polite"></div>`);
  const from = dialog.querySelector("[data-account-from]");
  const to = dialog.querySelector("[data-account-to]");
  const report = dialog.querySelector(".trading-account-report");
  const format = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  function displayMoney(value, currency) {
    return dashboardMoneyHidden() ? "••••" : esc(format.format(value) + (currency ? " " + currency : ""));
  }
  function render() {
    if (from.value && to.value && from.value > to.value) {
      report.textContent = "A data inicial precisa ser anterior ou igual à data final.";
      return;
    }
    const { accounts, currencies, count, wins, knownR, totalR } =
      tradingAccountReportMetrics(tradingAccountDirectory(tradingAccountPack()), from.value, to.value);
    report.innerHTML = `<dl class="trading-account-metrics">
      <div><dt>Operações fechadas</dt><dd>${count}</dd></div>
      <div><dt>Win rate</dt><dd>${count ? format.format(wins / count * 100) + "%" : "—"}</dd></div>
      <div><dt>Resultado em R · ${knownR}/${count}</dt><dd>${knownR ? format.format(totalR) + "R" : "—"}</dd></div>
    </dl>
    ${currencies.size ? `<h3>P&L por moeda</h3><dl class="trading-account-metrics">${[...currencies].map(([currency, net]) =>
      `<div><dt>${currency}</dt><dd class="${cl(net)}">${displayMoney(net, currency)}</dd></div>`).join("")}</dl>` : ""}
    <h3>Resultado por conta</h3>
    <div class="trading-account-list">${accounts.map((account) =>
      `<div class="trading-account-row"><div><strong>${esc(account.name)}</strong><small>${account.count} operação(ões)</small></div>
        <strong class="${cl(account.net)}">${account.count ? displayMoney(account.net, account.currency) : "—"}</strong></div>`).join("")}</div>
    ${accounts.some((account) => account.count && !/^[A-Z]{3}$/.test(account.currency))
      ? '<p class="muted-note">Resultados sem moeda definida aparecem apenas na respectiva conta.</p>' : ""}`;
  }
  from.addEventListener("change", render);
  to.addEventListener("change", render);
  render();
}
