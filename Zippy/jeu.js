// Grille du jour : même grille et mêmes règles que dans l'app Zippy.
(async () => {
  const root = document.getElementById("jeu");
  const text = root.dataset;
  const status = root.querySelector(".etat");
  const clearButton = root.querySelector(".effacer");
  const shareButton = root.querySelector(".partager");
  const fill = (s, values) => s.replace(/\{(\w)\}/g, (_, k) => values[k]);

  // La première grille est celle du lundi 21 décembre 2026 (voir dailyChallenge.ts dans l'app).
  const now = new Date();
  const day = Math.round(
    (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(2026, 11, 21)) / 86_400_000,
  );

  let packed;
  try {
    const levels = await (await fetch("levels.json")).json();
    packed = levels[((day % levels.length) + levels.length) % levels.length];
  } catch {
    status.textContent = text.error;
    return;
  }

  // '.' libre, '#' obstacle, 'A' = 1, 'B' = 2…
  const size = Math.sqrt(packed.length);
  const numberAt = [...packed].map((c) => (c >= "A" && c <= "Z" ? c.charCodeAt(0) - 64 : 0));
  const last = Math.max(...numberAt);
  const free = [...packed].filter((c) => c !== "#").length;
  const row = (i) => Math.floor(i / size);
  const col = (i) => i % size;

  const NS = "http://www.w3.org/2000/svg";
  const add = (parent, tag, attributes, content) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
    if (content !== undefined) node.textContent = content;
    parent.append(node);
    return node;
  };
  const margin = 0.12;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `${-margin} ${-margin} ${size + 2 * margin} ${size + 2 * margin}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", text.board);
  add(svg, "rect", { class: "fond", x: -margin, y: -margin, width: size + 2 * margin, height: size + 2 * margin, rx: 0.3 });
  const cells = [...packed].map((c, i) =>
    add(svg, "rect", { class: c === "#" ? "case bloquee" : "case", x: col(i) + 0.035, y: row(i) + 0.035, width: 0.93, height: 0.93, rx: 0.2 }),
  );
  const line = add(svg, "polyline", { class: "trace" });
  numberAt.forEach((n, i) => {
    if (!n) return;
    add(svg, "circle", { class: "pastille", cx: col(i) + 0.5, cy: row(i) + 0.5, r: 0.31 });
    add(svg, "text", { class: "numero", x: col(i) + 0.5, y: row(i) + 0.51 }, n);
  });
  root.querySelector(".grille").replaceChildren(svg);

  let path = [];
  let state = "playing";
  let startedAt = 0;
  let time = "";

  function draw() {
    cells.forEach((cell, i) => cell.classList.toggle("passee", path.includes(i)));
    const points = path.map((i) => `${col(i) + 0.5},${row(i) + 0.5}`);
    // Un seul point ne se dessine pas : on le double pour voir le départ.
    line.setAttribute("points", (points.length === 1 ? [points[0], points[0]] : points).join(" "));
    root.classList.toggle("gagne", state === "won");
    clearButton.disabled = path.length === 0 || state === "won";
    clearButton.hidden = state === "won";
    shareButton.hidden = root.querySelector(".suite").hidden = state !== "won";
    status.textContent =
      state === "won" ? fill(text.won, { t: time })
      : state === "empty" ? text.empty
      : state === "last" ? text.last
      : fill(text.number, { n: day + 1 });
  }

  function reset() {
    path = [];
    state = "playing";
    draw();
  }

  function visit(i) {
    if (state !== "playing" || packed[i] === "#") return;
    if (!path.length) {
      if (numberAt[i] !== 1) return;
      startedAt ||= Date.now();
      path = [i];
      return draw();
    }
    const head = path[path.length - 1];
    if (i === path[path.length - 2]) {
      path.pop();
      return draw();
    }
    if (Math.abs(row(i) - row(head)) + Math.abs(col(i) - col(head)) !== 1 || path.includes(i)) return;
    path.push(i);

    if (numberAt[i] === last || path.length === free) {
      const order = path.map((c) => numberAt[c]).filter(Boolean);
      const inOrder = order.length === last && order.every((n, k) => n === k + 1);
      if (path.length < free) state = "empty";
      else if (!inOrder || numberAt[i] !== last) state = "last";
      else {
        const seconds = Math.floor((Date.now() - startedAt) / 1000);
        time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
        state = "won";
      }
    }
    draw();
  }

  // Un geste rapide saute des cases : on les retrouve en suivant le segment.
  let previous = null;
  function moveTo(event) {
    const box = svg.getBoundingClientRect();
    const unit = (size + 2 * margin) / box.width;
    const to = { x: (event.clientX - box.left) * unit - margin, y: (event.clientY - box.top) * unit - margin };
    const from = previous ?? to;
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) * 8));
    let lastCell = -1;
    for (let k = previous ? 1 : steps; k <= steps; k++) {
      const x = Math.floor(from.x + ((to.x - from.x) * k) / steps);
      const y = Math.floor(from.y + ((to.y - from.y) * k) / steps);
      const cell = y * size + x;
      if (x < 0 || y < 0 || x >= size || y >= size || cell === lastCell) continue;
      lastCell = cell;
      if (cell !== path[path.length - 1]) visit(cell);
    }
    previous = to;
  }

  svg.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    if (state === "empty" || state === "last") reset();
    svg.setPointerCapture(event.pointerId);
    previous = null;
    moveTo(event);
  });
  svg.addEventListener("pointermove", (event) => {
    if (previous) moveTo(event);
  });
  for (const end of ["pointerup", "pointercancel"]) svg.addEventListener(end, () => (previous = null));

  clearButton.addEventListener("click", reset);
  shareButton.addEventListener("click", async () => {
    const message = fill(text.text, { n: day + 1, t: time });
    const url = document.querySelector('link[rel="canonical"]').href;
    try {
      if (navigator.share) return await navigator.share({ text: message, url });
      await navigator.clipboard.writeText(`${message}\n${url}`);
      const label = shareButton.textContent;
      shareButton.textContent = text.copied;
      setTimeout(() => (shareButton.textContent = label), 1500);
    } catch {
      // Partage annulé
    }
  });

  draw();
})();
