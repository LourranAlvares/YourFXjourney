/* Optional diary records share the existing workspace. Missing results never become zero-P&L trades. */
const diaryImageFlights = new WeakMap(),
  diarySaveFlights = new WeakSet();
let diaryNoticeTimer;
function diaryNotice(message, error = false) {
  const dialog = document.querySelector("#dlg");
  let local = dialog?.querySelector("#diary-save-status");
  if (dialog?.open && !local) {
    local = document.createElement("p");
    local.id = "diary-save-status";
    local.className = "diary-save-status";
    dialog.prepend(local);
  }
  if (local) {
    local.textContent = message;
    local.dataset.state = error ? "error" : "success";
    local.setAttribute("role", error ? "alert" : "status");
  }
  let toast = document.getElementById("journal-record-notice");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "journal-record-notice";
    toast.className = "journal-record-notice";
    document.body.append(toast);
  }
  toast.textContent = message;
  toast.dataset.state = error ? "error" : "success";
  toast.setAttribute("role", error ? "alert" : "status");
  toast.hidden = false;
  clearTimeout(diaryNoticeTimer);
  diaryNoticeTimer = setTimeout(() => {
    toast.hidden = true;
  }, 7000);
}
function diaryTrackImage(trade, promise) {
  let flights = diaryImageFlights.get(trade);
  if (!flights) {
    flights = new Set();
    diaryImageFlights.set(trade, flights);
  }
  const flight = Promise.resolve(promise);
  flights.add(flight);
  flight.then(
    () => flights.delete(flight),
    () => flights.delete(flight),
  );
  return flight;
}
async function diaryAddImages(files) {
  const trade = cur;
  const tasks = [...files].map((file) =>
    diaryTrackImage(
      trade,
      (async () => {
        const source = await decodeShotImage(file),
          scale = Math.min(1, 1000 / source.width),
          canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(source.width * scale));
        canvas.height = Math.max(1, Math.round(source.height * scale));
        canvas
          .getContext("2d")
          .drawImage(source, 0, 0, canvas.width, canvas.height);
        trade.img = Array.isArray(trade.img) ? trade.img : [];
        trade.img.push(canvas.toDataURL("image/jpeg", 0.8));
        if (cur === trade && document.querySelector("#dlg")?.open) thumbs();
      })(),
    ),
  );
  try {
    await Promise.all(tasks);
    return true;
  } catch (error) {
    diaryNotice(
      "Não foi possível abrir um dos prints. Os demais dados continuam no editor. " +
        error.message,
      true,
    );
    return false;
  }
}
addImg = diaryAddImages;
function diaryTradeCommission(trade) {
  if (Object.hasOwn(trade, "commission")) return rNumber(trade.commission);
  const imported = rNumber(trade.costBreakdown?.commission);
  return imported === null ? null : Math.abs(imported);
}
function diaryCommissionTotal(trades) {
  const known = trades.map(diaryTradeCommission).filter(Number.isFinite);
  return known.length ? known.reduce((total, cost) => total + cost, 0) : null;
}
function diaryCommissionEditor(trade) {
  const commission = diaryTradeCommission(trade);
  const included = trade.commissionIncluded ?? (!trade.isNew || !!trade.importSource || !!trade.ext);
  return `<div id="diary-commission-editor"><label>Comissão (opcional)${S.currency ? " · " + esc(S.currency) : ""}
    <input id="f_commission" inputmode="decimal" aria-describedby="diary-commission-help" value="${Number.isFinite(commission) ? esc(commission) : ""}" placeholder="Ex. 4,50"></label>
    <label><input id="f_commission_included" type="checkbox" ${included ? "checked" : ""}>
    O P&L informado já inclui a comissão</label><small id="diary-commission-help">Informe o total cobrado na abertura e no fechamento.</small></div>`;
}
function diaryNetAfterCommission(pnl, commission) {
  if (pnl === null || !Number.isFinite(commission) || commission < 0 ||
      document.getElementById("f_commission_included")?.checked) return pnl;
  return Number((pnl - commission).toFixed(10));
}
function diaryReadRecord() {
  const record = { ...cur };
  for (const [key, , type] of FL) {
    const input = document.getElementById("f_" + key),
      raw = input?.value ?? "";
    if (type === "number") {
      const parsed =
        typeof diaryFieldNumber === "function"
          ? diaryFieldNumber(key, raw)
          : rNumber(raw);
      if (raw.trim() && parsed === null)
        throw Error(
          "Confira o valor de " +
            (FL.find((f) => f[0] === key)?.[1] || key) +
            ". Use números como -5,20 ou -5.20.",
        );
      record[key] = parsed;
    } else record[key] = raw;
  }
  if (document.getElementById("f_pnl")?.dataset.breakEven === "true") record.breakEven = true;
  else delete record.breakEven;
  const commissionInput = document.getElementById("f_commission");
  if (commissionInput) {
    const raw = commissionInput.value.trim();
    const commission = diaryNumericValue(raw);
    if (raw && (commission === null || commission < 0)) {
      commissionInput.focus();
      throw Error("Informe a comissão total como um valor positivo ou deixe o campo vazio.");
    }
    record.commission = commission;
    record.commissionIncluded = document.getElementById("f_commission_included").checked;
    record.pnlBeforeCommission = !record.commissionIncluded && commission > 0 ? record.pnl : null;
    record.pnl = diaryNetAfterCommission(record.pnl, commission);
  }
  if (document.getElementById("f_leverage")) {
    const raw = document.getElementById("f_leverage").value;
    record.leverage = diaryFieldNumber("leverage", raw);
    if (raw.trim() && record.leverage === null)
      throw Error("Confira a alavancagem informada.");
  }
  record.symbol = String(record.symbol || "")
    .trim()
    .toUpperCase();
  for (const key of ["feelings", "notes", "lesson"])
    record[key] = document.getElementById("f_" + key)?.value || "";
  if (record.importSource === "mt5")
    record.mt5StopConfirmed = !!document.getElementById("f_mt5_stop_confirmed")
      ?.checked;
  const behavior = insReadBehavior();
  if (behavior) record.behavior = behavior;
  else delete record.behavior;
  record.img = Array.isArray(cur.img) ? [...cur.img] : [];
  return record;
}
const diaryCloseError =
  "Confira o fechamento. Use um ano com quatro dígitos, uma data válida e o horário.";
function diaryValidClose(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/.test(value))
    return false;
  const date = new Date(value + "Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 16) === value.slice(0, 16);
}
async function diarySaveRecord(mode = "auto") {
  const trade = cur,
    owner = K,
    dialog = document.querySelector("#dlg");
  if (!trade || !dialog?.open || diarySaveFlights.has(trade)) return false;
  diarySaveFlights.add(trade);
  try {
    const flights = [...(diaryImageFlights.get(trade) || [])];
    if (flights.length) {
      diaryNotice("Anexando os prints antes de salvar…");
      await Promise.all(flights);
    }
    if (cur !== trade || K !== owner || !dialog.open) return false;
    const record = diaryReadRecord();
    const review = document.getElementById("shot-reviewed");
    const alreadyRealized = S.trades.some((t) => t.id === record.id);
    const confirmed =
      mode === "complete" ||
      (review ? review.checked : !record.screenshotIntake || alreadyRealized);
    const validClose = diaryValidClose(record.close);
    const hasResult = validClose && Number.isFinite(record.pnl);
    if (mode !== "planned") {
      const closeInput = document.getElementById("f_close");
      if ((record.close && !validClose) || closeInput.validity.badInput) {
        closeInput.focus();
        throw Error(diaryCloseError);
      }
      if (mode === "complete" && !hasResult) {
        document.getElementById(validClose ? "f_pnl" : "f_close").focus();
        throw Error(validClose
          ? "Informe o resultado da operação."
          : "Informe a data e a hora de fechamento.");
      }
    }
    if (alreadyRealized && hasResult && !confirmed)
      throw Error("Confirme os campos reconhecidos antes de salvar a nova leitura do print.");
    const realized = mode !== "planned" && hasResult && confirmed;
    const now = new Date().toISOString();
    record.createdAt = record.createdAt || now;
    record.updatedAt = now;
    delete record.isNew;
    delete record.draftId;
    if (!trade.isNew && record.pnl !== trade.pnl) record.est = false;
    const id = record.id;
    let trades = S.trades.filter((t) => t.id !== id),
      drafts = (S.tradeDrafts || []).filter(
        (t) => t.id !== id && t.id !== trade.draftId,
      );
    if (realized) {
      delete record.status;
      const index = S.trades.findIndex((t) => t.id === id);
      if (index >= 0) {
        trades = [...S.trades];
        trades[index] = record;
      } else trades.push(record);
    } else {
      record.status = mode === "planned" ? "planned" : "journal";
      drafts.push(record);
    }
    const next = { ...S, trades, tradeDrafts: drafts };
    // Persist first: a quota/auth failure must keep both saved records and this editor intact.
    persistState(next);
    S = next;
    if (realized && tab === "trades") {
      diaryDate = record.close.slice(0, 10);
      diaryPage = 0;
    }
    shotGeneration++;
    dialog.close();
    R();
    diaryNotice(
      CLOUD_BOOT
        ? "Registro preservado neste navegador; aguardando confirmação da nuvem."
        : realized
          ? "Operação salva no Diário."
          : "Registro salvo no Diário. Complete o resultado e a data quando quiser incluir nas estatísticas.",
    );
    return true;
  } catch (error) {
    diaryNotice(
      "Não foi possível salvar. Seus campos e prints continuam no editor. " +
        (error.message || "Tente novamente."),
      true,
    );
    return false;
  } finally {
    diarySaveFlights.delete(trade);
  }
}
function diaryEditPartial(id) {
  const draft = (S.tradeDrafts || []).find((t) => t.id === id);
  if (!draft) return;
  edit(null);
  cur = JSON.parse(JSON.stringify(draft));
  cur.isNew = true;
  cur.draftId = id;
  for (const [key] of FL) {
    const input = document.getElementById("f_" + key);
    if (input) input.value = (key === "pnl" ? cur.pnlBeforeCommission ?? cur.pnl : cur[key]) ?? "";
  }
  document.getElementById("f_pnl").dataset.breakEven = String(cur.breakEven === true);
  document.getElementById("diary-commission-editor").outerHTML = diaryCommissionEditor(cur);
  for (const key of ["feelings", "notes", "lesson"])
    document.getElementById("f_" + key).value = cur[key] || "";
  const behavior = document.querySelector("#dlg .behavior-panel");
  if (behavior) {
    document.querySelector("#dlg .journal-plan-check")?.remove();
    behavior.outerHTML = insBehaviorForm();
  }
  if (cur.screenshotIntake) {
    document.getElementById("shot-results").innerHTML =
      '<label class="shot-review"><input id="shot-reviewed" type="checkbox"> Conferi os campos reconhecidos para usar nos resultados</label>';
  }
  document.getElementById("trade-technical").open =
    typeof journalQuickRefresh !== "function";
  if (document.getElementById("f_leverage"))
    document.getElementById("f_leverage").value = cur.leverage ?? "";
  thumbs();
  if (typeof journalQuickRefresh === "function") journalQuickRefresh(true);
  const save = document.querySelector('#dlg button[onclick="saveT()"]');
  const complete = document.createElement("button");
  complete.className = "b";
  complete.type = "button";
  complete.textContent = cur.screenshotIntake
    ? "Confirmar dados e concluir"
    : "Concluir operação";
  complete.onclick = () => diarySaveRecord("complete");
  save.after(complete);
  document.getElementById("shot-status").textContent =
    "Para concluir, informe o resultado e o fechamento. Confira os dados do print, se houver.";
  if (typeof journalQuickRefresh === "function") journalQuickRefresh();
}
function diaryPartialList(records) {
  if (!records.length) return "";
  return `<section class="card diary-partials" aria-label="Registros do Diário sem resultado"><div class="section-head"><h2>Operações em revisão e planejamentos</h2><span>${records.length} registro(s)</span></div><p class="muted-note">Confirme o fechamento e o resultado para incluir a operação nas estatísticas.</p><div class="diary-partial-grid">${[
    ...records,
  ]
    .reverse()
    .map((record) => {
      const image = (record.img || []).find(
        (src) => typeof taSafeImage === "function" && taSafeImage(src),
      );
      return `<article class="diary-partial-card">${image ? `<img src="${esc(image)}" alt="Print do registro ${esc(record.symbol || "sem ativo")}" loading="lazy">` : ""}<div><h3>${esc(record.symbol || "Registro sem ativo informado")}</h3><p>${esc(record.notes || record.lesson || record.feelings || "Você pode adicionar detalhes quando quiser.")}</p><small>${esc(record.close || "Fechamento não informado")}</small>${typeof record.pnl === "number" ? `<p>Resultado informado: <b>${esc(formatAccountMoney(record.pnl))}</b> · aguardando conclusão</p>` : ""}<div class="row"><button class="b s" data-id="${esc(record.id)}" onclick="editShotDraft(this.dataset.id)">Revisar / concluir</button><button class="b s" data-id="${esc(record.id)}" onclick="deleteShotDraft(this.dataset.id)">Excluir registro</button></div></div></article>`;
    })
    .join("")}</div></section>`;
}

function diaryIsLegacyNote(record) {
  return record.status === "journal" &&
    !!(record.notes || record.feelings || record.lesson) &&
    !record.screenshotIntake && !record.img?.length &&
    ![
      "symbol", "open", "close", "side", "strategy", "setup", "entry", "exit",
      "stop", "target", "size", "risk", "pnl", "plannedRR", "realizedR",
    ].some((key) => record[key] != null && record[key] !== "");
}

function diaryLegacyNote(record) {
  return {
    ...record,
    kind: "note",
    date: record.createdAt?.slice(0, 10) || "",
    text: [record.notes, record.feelings, record.lesson].filter(Boolean).join("\n\n"),
  };
}

function diaryWrittenEntries() {
  return [
    ...(S.diaryEntries || []),
    ...(S.tradeDrafts || []).filter(diaryIsLegacyNote).map(diaryLegacyNote),
  ];
}

function diaryEntryList(entries) {
  const sorted = entries.slice().sort((a, b) => b.date.localeCompare(a.date));
  return `<section class="card diary-written-entries" aria-labelledby="diary-written-title">
    <h2 id="diary-written-title">Notas e dias sem operar</h2>
    ${sorted.length ? `<div class="diary-partial-grid">${sorted.map((entry) => `
      <article class="diary-partial-card">
        <div>
          <h3>${entry.kind === "no-trade" ? "Dia sem operar" : "Nota"}</h3>
          <small>${entry.date ? esc(entry.date.split("-").reverse().join("/")) : "Sem data"}</small>
          ${entry.text ? `<p class="diary-entry-text">${esc(entry.text)}</p>` : ""}
          <button class="b s" type="button" data-id="${esc(entry.id)}" onclick="diaryOpenEntry(null, this.dataset.id)">Editar registro</button>
        </div>
      </article>`).join("")}</div>` : "<p>Nenhum registro neste período.</p>"}
  </section>`;
}

function diaryOpenEntry(kind, id) {
  const dialog = document.getElementById("diary-entry-dialog");
  const stored = (S.diaryEntries || []).find((entry) => entry.id === id);
  const legacy = !stored && (S.tradeDrafts || []).find(
    (record) => record.id === id && diaryIsLegacyNote(record),
  );
  if (id && !stored && !legacy) return;
  const entry = stored || (legacy && diaryLegacyNote(legacy));
  const owner = K;
  kind = entry?.kind || kind;
  const isNote = kind === "note";
  const date = entry?.date || (diaryPeriod !== "all" && diaryDate) || taDailyDate();
  dialog.innerHTML = `<h2 id="diary-entry-title">${isNote ? "Nota do diário" : "Dia sem operar"}</h2>
    <form class="diary-text-form">
      <label>Data<input name="date" type="date" max="9999-12-31" required value="${esc(date)}"></label>
      <label>${isNote ? "Nota" : "Detalhes (opcional)"}<textarea name="text" rows="5" ${isNote ? "required" : ""}>${esc(entry?.text || "")}</textarea></label>
      <p role="alert" class="diary-save-status" data-state="error" hidden></p>
      <div class="row">
        ${entry ? '<button class="b d" type="button" data-delete-entry>Excluir registro</button>' : ""}
        <button class="b s" type="button" onclick="this.closest('dialog').close()">Cancelar</button>
        <button class="b" type="submit">Salvar registro</button>
      </div>
    </form>`;
  const form = dialog.querySelector("form");
  const error = form.querySelector('[role="alert"]');
  function persist(replacement) {
    if (K !== owner) return;
    const entries = (S.diaryEntries || []).filter((row) => row.id !== id);
    if (replacement) entries.push(replacement);
    const next = { ...S, diaryEntries: entries };
    if (legacy) next.tradeDrafts = S.tradeDrafts.filter((record) => record.id !== id);
    try {
      persistState(next);
    } catch (err) {
      error.textContent = err.message || "Não foi possível salvar o registro.";
      error.hidden = false;
      return;
    }
    S = next;
    if (replacement) diaryDate = replacement.date;
    dialog.close();
    R();
    diaryNotice(CLOUD_BOOT
      ? "Alteração preservada neste navegador; aguardando confirmação da nuvem."
      : replacement ? "Registro salvo no Diário." : "Registro excluído.");
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    const date = form.elements.date.value;
    const text = form.elements.text.value.trim();
    const validDate = diaryValidClose(date + "T00:00");
    if (!validDate || (isNote && !text)) {
      error.textContent = !validDate
        ? "Informe uma data válida."
        : "Escreva a nota antes de salvar.";
      error.hidden = false;
      return;
    }
    persist({ ...entry, id: id || mk({}).id, kind, date, text });
  };
  const deleteButton = form.querySelector("[data-delete-entry]");
  if (deleteButton) deleteButton.onclick = () => {
    if (confirm("Excluir este registro do Diário?")) persist(null);
  };
  dialog.showModal();
}
