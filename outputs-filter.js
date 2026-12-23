// 성과 목록 필터. 연도, 유형, 주제, 검색어를 모두 만족하는 항목만 보여준다.
(() => {
  const form = document.getElementById("o-filter");
  if (!form) return;
  const controls = {};
  for (const name of ["year", "type", "topic", "q"]) controls[name] = document.getElementById("o-" + name);
  const count = document.getElementById("o-count");
  const empty = document.getElementById("o-empty");
  const normalize = (text) => text.normalize("NFC").toLowerCase();
  const items = [...document.querySelectorAll(".o-item")].map((el) => ({
    el,
    year: el.dataset.year,
    type: el.dataset.type,
    topics: el.dataset.topics.split(" "),
    text: normalize([".o-title", ".o-authors", ".o-venue", ".o-summary"]
      .map((s) => el.querySelector(s)?.textContent ?? "").join("\n")),
  }));

  function apply() {
    const year = controls.year.value, type = controls.type.value, topic = controls.topic.value;
    const words = normalize(controls.q.value).split(/\s+/).filter(Boolean);
    let shown = 0, lastYear = null;
    for (const item of items) {
      const match = (!year || item.year === year) && (!type || item.type === type)
        && (!topic || item.topics.includes(topic)) && words.every((w) => item.text.includes(w));
      item.el.hidden = !match;
      if (!match) continue;
      shown += 1;
      // 보이는 항목 가운데 같은 해의 첫 항목에만 연도를 크게 보인다
      item.el.classList.toggle("is-repeat", item.year !== "" && item.year === lastYear);
      lastYear = item.year;
    }
    count.textContent = shown === items.length ? `전체 ${shown}건` : `전체 ${items.length}건 중 ${shown}건`;
    empty.hidden = shown > 0;
  }

  // 조건을 주소에 남겨 새로고침하거나 링크를 보내도 유지되게 한다
  function save() {
    const params = new URLSearchParams();
    for (const [name, control] of Object.entries(controls)) {
      const value = control.value.trim();
      if (value) params.set(name, value);
    }
    const query = params.toString();
    history.replaceState(null, "", location.pathname + (query ? "?" + query : "") + location.hash);
  }

  function load() {
    const params = new URLSearchParams(location.search);
    for (const [name, control] of Object.entries(controls)) {
      control.value = params.get(name) ?? "";
      if (control.selectedIndex === -1) control.value = "";   // 목록에 없는 값은 전체로 본다
    }
    apply();
  }

  const update = () => { apply(); save(); };
  form.addEventListener("input", update);
  form.addEventListener("submit", (event) => event.preventDefault());
  form.addEventListener("reset", () => setTimeout(update));   // 값이 비워진 뒤에 적용한다
  window.addEventListener("pageshow", load);
  form.hidden = false;
  load();
})();
