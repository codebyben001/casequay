const el = (id) => document.getElementById(id);
function add(parent, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}
el("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(el("cmd").textContent);
    el("copy").textContent = "Copied";
  } catch {
    el("copy").textContent = "Select the commands above";
  }
};
function show({ configurations, rows }) {
  el("summary").textContent = configurations
    .map(
      (c) =>
        c.config +
        " · " +
        c.passed +
        "/" +
        c.measured +
        " passed · " +
        (c.usd === null ? "cost unknown" : c.usage + " USD " + c.usd),
    )
    .join("\n");
  const buttons = [];
  function select(r) {
    buttons.forEach(([b, row]) =>
      b.setAttribute("aria-pressed", String(row === r)),
    );
    const d = el("detail");
    d.replaceChildren();
    add(d, "small", r.id + " / " + r.stage + " / " + r.change);
    add(d, "h2", r.task || r.input.task);
    add(d, "h3", "Available at decision time");
    add(d, "pre", r.input.base);
    for (const [k, v] of Object.entries(r.input.sources))
      add(d, "p", k + " — " + v);
    if (r.input.proposal) add(d, "pre", r.input.proposal);
    add(d, "h3", "Answers and hidden key");
    r.results.forEach((v, i) =>
      add(
        d,
        "pre",
        configurations[i].config + " · " + v.status + "\n" + (v.value ?? "—"),
      ),
    );
    add(d, "pre", "Expected\n" + r.expected);
    add(d, "p", r.reason);
  }
  for (const id of new Set(rows.map((r) => r.id))) {
    const group = add(el("cases"), "div", "");
    add(
      group,
      "strong",
      id === "grace" ? "Reserved pickup" : "Standard pickup",
    );
    for (const r of rows.filter((r) => r.id === id)) {
      const b = add(group, "button", r.stage + "\n" + r.change);
      b.className = r.change;
      b.onclick = () => select(r);
      buttons.push([b, r]);
    }
  }
  select(rows.find((r) => r.change === "regression") || rows[0]);
}
fetch(new URL("./report.json", document.currentScript.src))
  .then((r) => r.json())
  .then(show)
  .catch(
    () =>
      (el("summary").textContent =
        "Report unavailable. Try the local replay below."),
  );
