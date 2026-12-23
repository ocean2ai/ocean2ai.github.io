-- data/의 내보낸 이력과 성과로 홈, 소개, 연구, 성과 화면을 만든다.
-- 사용법: {{< profile 구역이름 >}}
-- 값이 없는 줄과 구역은 표시하지 않는다.

local function read_data(name)
  -- 한글 경로에서도 열리도록 상대 경로를 쓴다
  local path = (quarto.project.offset or ".") .. "/data/" .. name
  local file = io.open(path, "r")
  if not file then error("데이터 파일을 열 수 없음: data/" .. name) end
  local text = file:read("a")
  file:close()
  return pandoc.read("---\n" .. text .. "\n---\n", "markdown-citations-smart").meta
end

local function str(value)
  if value == nil then return nil end
  local text = pandoc.utils.stringify(value)
  if text ~= "" then return text end
end

local function esc(text)
  return (text:gsub("[&<>\"]", { ["&"] = "&amp;", ["<"] = "&lt;", [">"] = "&gt;", ['"'] = "&quot;" }))
end

-- 값이 있는 것만 이어 붙인다
local function join(sep, ...)
  local parts = {}
  for i = 1, select("#", ...) do
    local text = str((select(i, ...)))
    if text then parts[#parts + 1] = text end
  end
  if #parts > 0 then return table.concat(parts, sep) end
end

local function tag(name, class, text, attrs)
  if not text then return "" end
  return string.format('<%s class="%s"%s>%s</%s>', name, class, attrs or "", esc(text), name)
end

local function en(name, class, text)
  return tag(name, class, text, ' lang="en"')
end

-- 번호가 붙는 섹션. 왼쪽에 번호와 짧은 이름, 오른쪽에 큰 제목. 빈 섹션은 번호를 쓰지 않는다
local section_number = 0

local function numbered(label, title, body, label_attrs)
  if body == "" then return "" end
  section_number = section_number + 1
  return '<section class="h-section"><p class="h-label"><span class="h-num">' .. string.format("%02d", section_number)
    .. "</span> <span" .. (label_attrs or "") .. ">" .. esc(label) .. '</span></p><div class="h-main"><h2 class="no-anchor">'
    .. esc(title) .. "</h2>" .. body .. "</div></section>"
end

-- 소개 페이지의 섹션. 짧은 이름을 영문으로 쓴다
local function section(title, title_en, body)
  return numbered(title_en, title, body, ' lang="en"')
end

local function date(value)
  local text = str(value)
  return text and (text:gsub("-", "."))
end

local function period(item)
  local first, last = date(item.start), date(item["end"])
  if not last and item.current == true then last = "현재" end
  if first and first == last then return first end
  if first and last then return first .. " – " .. last end
  if first then return first .. " –" end
  return last and ("– " .. last)
end

local function row(when, main, sub, english, now)
  return (now and '<li class="is-now">' or "<li>") .. '<span class="p-when">' .. esc(when or "") .. '</span><div>'
    .. tag("div", "p-main", main) .. tag("div", "p-sub", sub) .. en("div", "p-en", english) .. "</div></li>"
end

-- 끝난 날이 없으면 지금 하는 일이다
local function is_now(item)
  return str(item.start) ~= nil and str(item["end"]) == nil
end

local function list(rows)
  if #rows == 0 then return "" end
  return '<ul class="p-list">' .. table.concat(rows) .. "</ul>"
end

local function topic_cards(profile, title, title_en)
  local cards = {}
  for _, item in ipairs(profile.interests or {}) do
    local words = {}
    for _, word in ipairs(item.keywords or {}) do
      words[#words + 1] = "<li>" .. esc(str(word)) .. "</li>"
    end
    cards[#cards + 1] = '<div>' .. tag("h3", "p-card-title no-anchor", str(item.name))
      .. en("div", "p-en", str(item.name_en))
      .. (#words > 0 and '<ul class="p-tags">' .. table.concat(words) .. "</ul>" or "") .. "</div>"
  end
  if #cards == 0 then return "" end
  return section(title, title_en, '<div class="p-interests">' .. table.concat(cards) .. "</div>")
end

-- 연구 주제와 성과 유형. 화면에 이 순서로 나온다
local TOPICS = {
  { "msp", "해양공간계획·정책" },
  { "marine-ai", "해양 AI·GeoAI" },
  { "digital-twin", "디지털 트윈·시뮬레이션" },
  { "s100", "S-100·해양디지털" },
}
local TYPES = { { "paper", "논문" }, { "report", "보고서" }, { "presentation", "발표" } }
local STATUSES = { ongoing = "진행 중", planned = "기획 중", done = "완료" }

local function label_of(pairs_list, key)
  for _, pair in ipairs(pairs_list) do
    if pair[1] == key then return pair[2] end
  end
  return key
end

local function strings(values)
  local result = {}
  for _, value in ipairs(values or {}) do result[#result + 1] = str(value) end
  return result
end

-- 최신순. 연도가 같으면 카탈로그 순서, 연도가 없으면 맨 뒤
local function sorted_outputs()
  local items = {}
  for n, item in ipairs(read_data("outputs.yml").outputs or {}) do
    items[n] = { n = n, year = tonumber(str(item.year)) or 0, item = item }
  end
  table.sort(items, function(a, b)
    if a.year ~= b.year then return a.year > b.year end
    return a.n < b.n
  end)
  for n, entry in ipairs(items) do items[n] = entry.item end
  return items
end

local function options(id, label, choices)
  local html = { '<label class="o-field" for="' .. id .. '"><span>' .. label .. '</span><select id="' .. id
    .. '" class="form-select"><option value="">전체</option>' }
  for _, choice in ipairs(choices) do
    html[#html + 1] = '<option value="' .. esc(choice[1]) .. '">' .. esc(choice[2]) .. "</option>"
  end
  html[#html + 1] = "</select></label>"
  return table.concat(html)
end

local views = {}

-- 소개글의 첫 문장은 큰 제목으로, 나머지는 설명으로 쓴다
local function split_intro(text)
  if not text then return nil end
  local first, rest = text:match("^(.-)%.%s+(.+)$")
  if first then return first, rest end
  return (text:gsub("%.$", ""))
end

local function read_figure()
  local file = io.open((quarto.project.offset or ".") .. "/_extensions/sea-figure.svg", "r")
  if not file then error("도면 파일을 열 수 없음: _extensions/sea-figure.svg") end
  local svg = file:read("a")
  file:close()
  return svg
end

-- 도면 장면. 순서와 이름은 연구 주제와 같다. 움직임은 sea-figure.js가 그린다
local SCENES = {
  msp = { note = "바다의 쓰임을 나누고, 서로 부딪히는 곳을 찾습니다.",
    alt = "가상 해역에 용도구역 다섯 개가 차례로 칠해지고, 새 풍력 후보 구역이 어업활동보호 구역과 겹치는 곳이 표시된다." },
  ["marine-ai"] = { note = "흩어진 관측을 유형으로 묶고, 질문에 맞는 해역을 찾습니다.",
    alt = "바다에 흩어진 관측점이 어업 활동, 생태 자료, 바람 조건으로 묶이고, 어업과 겹치지 않는 풍력 후보지를 묻는 질문에 맞는 구역이 강조된다." },
  ["digital-twin"] = { note = "계획이 바뀌면 뱃길이 어떻게 달라지는지 미리 봅니다.",
    alt = "상선이 항로를 따라 오가다가, 항로 위에 풍력단지가 들어서자 남쪽으로 돌아가는 새 항로로 다닌다." },
  s100 = { note = "따로 있던 해양정보를 한 장의 해도로 겹쳐 봅니다.",
    alt = "수심, 항로, 해류 정보가 세 층으로 나뉘었다가 한 장의 해도로 겹친다." },
}

-- 스크립트가 켜기 전에는 숨겨 둔다. 스크립트가 없으면 정지 도면만 보인다
local function figure_controls()
  local tabs = {}
  for n, topic in ipairs(TOPICS) do
    local scene = SCENES[topic[1]]
    tabs[n] = '<button type="button" role="tab" id="sea-tab-' .. n .. '" aria-controls="sea-stage" aria-selected="false" data-scene="'
      .. topic[1] .. '" data-note="' .. esc(scene.note) .. '" data-alt="' .. esc(scene.alt) .. '"><span class="h-num">'
      .. string.format("%02d", n) .. "</span> " .. esc(topic[2]) .. "</button>"
  end
  return '<div class="h-controls" hidden><div class="h-tabs" role="tablist" aria-label="도면 장면">' .. table.concat(tabs)
    .. '</div><div class="h-note-row"><p class="h-note"></p><button type="button" class="h-pause" aria-label="도면 일시정지">'
    .. '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="i-pause" d="M8 6v12M16 6v12"/><path class="i-play" d="M8 5l11 7-11 7z"/></svg></button></div></div>'
end

-- 제목에 h1을 쓰면 Quarto가 첫 영역 밖으로 옮긴다. 그래서 role로 같은 뜻을 준다
function views.hero(profile)
  section_number = 0
  local b, intro = profile.basic or {}, profile.intro or {}
  local _, detail = split_intro(str(intro.ko))
  local function line(label, main, english)
    if not main then return "" end
    return "<div><dt>" .. label .. "</dt><dd>" .. esc(main) .. en("span", "h-en", english) .. "</dd></div>"
  end
  return '<div class="h-hero"><div class="h-text"><p class="h-kicker">해양공간·AI 연구</p>'
    .. '<div class="h-title" role="heading" aria-level="1"><span>바다를 누가,</span> <span>어디서, <em>어떻게</em></span> <span>쓸 것인가</span></div>'
    .. tag("p", "h-detail", detail)
    .. '<dl class="h-person">' .. line("이름", str(b.name), str(b.name_en))
    .. line("소속", join(" ", b.affiliation, join("\u{a0}·\u{a0}", b.department, b.position)),
      join(", ", b.position_en, b.department_en, b.affiliation_en)) .. "</dl>"
    .. '<p class="h-buttons"><a class="h-btn h-btn-main" href="outputs.html">연구 성과 보기</a>'
    .. '<a class="h-btn" href="about.html">소개</a></p></div>'
    .. '<figure class="h-figure"><div class="h-sheet"><p class="h-fig-head" lang="en">FIG. 01 · <b>MARINE SPACE</b></p>'
    .. '<div class="h-stage" id="sea-stage">' .. read_figure() .. '<canvas role="img" hidden></canvas></div></div>'
    .. figure_controls() .. "<figcaption>설명을 위해 만든 가상의 해역입니다</figcaption></figure></div>"
end

-- 주제별 선 그림
local ICONS = {
  -- 구역을 나눈 해도
  msp = '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14M3 13l6-2 6 2 6-2"/>',
  -- 연결망과 물결
  ["marine-ai"] = '<circle cx="5" cy="9" r="2"/><circle cx="12" cy="4.5" r="2"/><circle cx="19" cy="9" r="2"/>'
    .. '<path d="M6.7 7.9l3.6-2.3M13.7 5.6l3.6 2.3M7 9h10"/>'
    .. '<path d="M3 15c1.5-1.4 3-1.4 4.5 0s3 1.4 4.5 0 3-1.4 4.5 0 3 1.4 4.5 0M3 19.5c1.5-1.4 3-1.4 4.5 0s3 1.4 4.5 0 3-1.4 4.5 0 3 1.4 4.5 0"/>',
  -- 현실과 똑같은 모형
  ["digital-twin"] = '<rect x="3" y="3" width="12" height="12" rx="1"/>'
    .. '<path d="M18 9h2a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H10a1 1 0 0 1-1-1v-2" stroke-dasharray="2.5 2"/><path d="M6 11l2.5-3 2 2L12 7"/>',
  -- 겹친 정보 층
  s100 = '<path d="M12 3l9 4.5-9 4.5-9-4.5z"/><path d="M3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5"/>',
}

function views.topics(profile)
  local cards = {}
  for number, item in ipairs(profile.interests or {}) do
    local topic, words = str(item.topic), {}
    for n, word in ipairs(strings(item.keywords)) do words[n] = "<li>" .. esc(word) .. "</li>" end
    -- 링크는 제목에만 두고, 누르는 범위는 styles.scss에서 카드 전체로 넓힌다
    cards[#cards + 1] = '<div class="h-card"><div class="h-card-top"><span class="h-num" aria-hidden="true">'
      .. string.format("%02d", number) .. '</span><svg class="h-icon" viewBox="0 0 24 24" aria-hidden="true">'
      .. (ICONS[topic] or "") .. '</svg></div><h3 class="h-card-title no-anchor"><a href="research.html#' .. esc(topic) .. '">'
      .. esc(str(item.name) or topic) .. "</a></h3>" .. en("div", "p-en", str(item.name_en))
      .. tag("p", "h-question", str(item.question))
      .. (#words > 0 and '<ul class="h-tags">' .. table.concat(words) .. "</ul>" or "") .. "</div>"
  end
  if #cards == 0 then return "" end
  return numbered("연구 주제", "바다 이용을 둘러싼 네 가지 질문", '<div class="h-cards">' .. table.concat(cards) .. "</div>")
end

function views.interests(profile)
  return topic_cards(profile, "관심분야", "Research Interests")
end

-- notes 폴더의 글을 최신순으로 읽는다
local function recent_posts(limit)
  local folder = (quarto.project.offset or ".") .. "/notes"
  local ok, names = pcall(pandoc.system.list_directory, folder)
  local posts = {}
  for _, name in ipairs(ok and names or {}) do
    if name:match("^[^_.].*%.qmd$") then
      local file = assert(io.open(folder .. "/" .. name, "r"))
      local meta = pandoc.read(file:read("a"), "markdown-citations-smart").meta
      file:close()
      if str(meta.title) and meta.draft ~= true then
        posts[#posts + 1] = { name = name, title = str(meta.title), date = str(meta.date) or "",
          kind = join(", ", table.unpack(strings(meta.categories))) }
      end
    end
  end
  table.sort(posts, function(a, b)
    if a.date ~= b.date then return a.date > b.date end
    return a.name > b.name
  end)
  return { table.unpack(posts, 1, math.min(limit, #posts)) }
end

-- 대표 성과와 최근 글
function views.highlights()
  local works, posts = {}, {}
  for _, item in ipairs(read_data("outputs.yml").outputs or {}) do
    if item.featured == true and #works < 3 then
      works[#works + 1] = "<li>" .. tag("span", "h-item", str(item.title))
        .. tag("span", "h-meta", join(" · ", item.year, label_of(TYPES, str(item.type)), item.venue)) .. "</li>"
    end
  end
  for n, post in ipairs(recent_posts(3)) do
    posts[n] = '<li><a class="h-item" href="notes/' .. esc((post.name:gsub("%.qmd$", ".html"))) .. '">'
      .. esc(post.title) .. "</a>" .. tag("span", "h-meta", join(" · ", date(post.date), post.kind)) .. "</li>"
  end
  local function block(label, title, rows)
    if #rows == 0 then return "" end
    return numbered(label, title, '<ul class="h-list">' .. table.concat(rows) .. "</ul>")
  end
  return block("대표 성과", "먼저 소개하는 성과", works) .. block("최근 글", "최근에 쓴 글", posts)
end

function views.footer(profile)
  local email = str((profile.basic or {}).email)
  return '<div class="f-info">' .. (email and '<a href="mailto:' .. esc(email) .. '">' .. esc(email) .. "</a>" or "")
    .. "<span>개인 연구 블로그이며 소속 기관의 공식 입장이 아닙니다</span></div>"
end

function views.research(profile)
  local rows, works = {}, sorted_outputs()
  for number, item in ipairs(profile.interests or {}) do
    local topic, related, total = str(item.topic), {}, 0
    for _, work in ipairs(works) do
      if pandoc.List(strings(work.topics)):includes(topic) then
        total = total + 1
        if total <= 3 then
          related[#related + 1] = '<li><span class="r-year">' .. esc(str(work.year) or "") .. "</span>"
            .. tag("span", "r-work", str(work.title)) .. tag("span", "r-meta", label_of(TYPES, str(work.type))) .. "</li>"
        end
      end
    end
    local status = str(item.status)
    local body = '<section class="r-row" id="' .. esc(topic) .. '"><div><span class="h-num">' .. string.format("%02d", number)
      .. "</span>" .. tag("h2", "no-anchor", str(item.name))
      .. (status and tag("span", "r-status r-" .. esc(status), STATUSES[status] or status) or "") .. "</div><div>"
      .. tag("p", "r-question", str(item.question))
    if total > 0 then
      body = body .. '<h3 class="r-label no-anchor">관련 성과</h3><ul class="r-works">' .. table.concat(related) .. "</ul>"
        .. '<a class="r-more" href="outputs.html?topic=' .. esc(topic) .. '" aria-label="'
        .. esc(str(item.name) or topic) .. ' 성과 모두 보기">성과 모두 보기 (' .. total .. "건)</a>"
    end
    rows[#rows + 1] = body .. "</div></section>"
  end
  return table.concat(rows)
end

function views.outputs()
  local works, rows = sorted_outputs(), {}
  if #works == 0 then return "" end
  local years, used, seen = {}, {}, {}
  local last_year
  for _, item in ipairs(works) do
    local year, kind, topics = str(item.year), str(item.type), strings(item.topics)
    if year and not seen[year] then
      seen[year] = true
      years[#years + 1] = { year, year .. "년" }
    end
    used[kind] = true
    local names = {}
    for n, topic in ipairs(topics) do
      used[topic] = true
      names[n] = "<li>" .. esc(label_of(TOPICS, topic)) .. "</li>"
    end
    local doi = str(item.doi)
    if doi then doi = doi:gsub("^https?://d?x?%.?doi%.org/", "") end
    rows[#rows + 1] = '<li class="o-item' .. (year and year == last_year and " is-repeat" or "") .. '" data-year="' .. esc(year or "") .. '" data-type="' .. esc(kind)
      .. '" data-topics="' .. esc(table.concat(topics, " ")) .. '"><div class="o-side">'
      .. tag("span", "o-year", year) .. '</div><div class="o-body">' .. tag("p", "o-type", label_of(TYPES, kind))
      .. tag("h2", "o-title no-anchor", str(item.title))
      .. tag("p", "o-authors", join(", ", table.unpack(strings(item.authors))))
      .. tag("p", "o-venue", str(item.venue)) .. tag("p", "o-summary", str(item.summary))
      .. '<ul class="p-tags">' .. table.concat(names) .. "</ul>"
      .. (doi and '<a class="o-doi" href="https://doi.org/' .. esc(doi) .. '">DOI: ' .. esc(doi) .. "</a>" or "")
      .. "</div></li>"
    last_year = year
  end
  local function in_use(all)
    local result = {}
    for _, pair in ipairs(all) do
      if used[pair[1]] then result[#result + 1] = pair end
    end
    return result
  end
  -- 필터는 outputs-filter.js가 켠다. 스크립트가 없으면 전체 목록만 보인다
  return '<form id="o-filter" class="o-filter" role="search" hidden>'
    .. options("o-year", "연도", years) .. options("o-type", "유형", in_use(TYPES))
    .. options("o-topic", "주제", in_use(TOPICS))
    .. '<label class="o-field o-search" for="o-q"><span>검색</span><input id="o-q" type="search" class="form-control"'
    .. ' placeholder="제목, 저자, 게재처, 요약" autocomplete="off"></label>'
    .. '<div class="o-status"><span id="o-count" role="status"></span>'
    .. '<button type="reset">초기화</button></div></form>'
    .. '<ul class="o-list">' .. table.concat(rows) .. "</ul>"
    .. '<p id="o-empty" class="o-empty" hidden>조건에 맞는 성과가 없습니다.</p>'
end

function views.intro(profile)
  section_number = 0
  local intro = profile.intro or {}
  return tag("p", "p-lead", str(intro.ko)) .. en("p", "p-lead-en", str(intro.en))
end

function views.career(profile)
  local rows = {}
  for _, item in ipairs(profile.career or {}) do
    rows[#rows + 1] = row(period(item), str(item.org), str(item.role), join(", ", item.role_en, item.org_en), is_now(item))
  end
  return section("경력", "Experience", list(rows))
end

function views.education(profile)
  local rows = {}
  for _, item in ipairs(profile.education or {}) do
    local field = str(item.field)
    if field and str(item.specialization) then field = field .. "(" .. str(item.specialization) .. ")" end
    local school = join(" ", item.school, item.department)
    if school and str(item.country) then school = school .. ", " .. str(item.country) end
    rows[#rows + 1] = row(str(item.year), school, join(" · ", field, item.degree),
      join(", ", item.degree_en, item.field_en, item.department_en, item.school_en))
  end
  return section("학력", "Education", list(rows))
end

function views.activities(profile)
  local order, groups = {}, {}
  for _, item in ipairs(profile.activities or {}) do
    local name = str(item.group) or "기타"
    if not groups[name] then
      groups[name] = {}
      order[#order + 1] = name
    end
    table.insert(groups[name], row(period(item), str(item.org), str(item.role), join(", ", item.role_en, item.org_en), is_now(item)))
  end
  local body = {}
  for _, name in ipairs(order) do
    body[#body + 1] = tag("h3", "p-group no-anchor", name) .. list(groups[name])
  end
  return section("대외활동", "Professional Activities", table.concat(body))
end

function views.awards(profile)
  local order, groups = {}, {}
  for _, item in ipairs(profile.awards or {}) do
    local name = str(item.group) or "기타"
    if not groups[name] then
      groups[name] = {}
      order[#order + 1] = name
    end
    local number = str(item.number)
    table.insert(groups[name], row(date(item.date), str(item.title),
      join(" · ", item.org, number and ("등록번호 " .. number)), str(item.title_en)))
  end
  local body = {}
  for _, name in ipairs(order) do
    body[#body + 1] = tag("h3", "p-group no-anchor", name) .. list(groups[name])
  end
  return section("수상·특허", "Awards & Patents", table.concat(body))
end

function views.contact(profile)
  local email = str((profile.basic or {}).email)
  if not email then return "" end
  return section("연락처", "Contact",
    '<p><a href="mailto:' .. esc(email) .. '">' .. esc(email) .. "</a></p>")
end

return {
  ["profile"] = function(args)
    local name = str(args[1])
    local view = views[name]
    if not view then error("없는 구역: " .. tostring(name)) end
    return pandoc.RawBlock("html", view(read_data("profile.yml")))
  end,
}
