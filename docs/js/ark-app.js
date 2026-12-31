/* 명방 랜덤 편성·통합전략 화면. 상태(state)를 바꾸고 render()로 다시 그리는 구조. */
(function () {
  'use strict';
  const { el, $, $$, store, toast } = Common;
  const Core = ArkCore;
  const OPS = window.ARK_OPERATORS;
  const OP_BY_ID = new Map(OPS.map((op) => [op.id, op]));
  const SAVE_KEY = 'ark-random-v2';
  const hashMode = () => ({ '#is': 'is', '#op': 'op' })[location.hash];

  const saved = store.get(SAVE_KEY, {});
  const state = {
    mode: hashMode() || saved.mode || 'op',
    filter: loadFilter(saved.filter),
    teamSize: saved.teamSize || 12,
    team: [],
    // 모집권 클래스는 여러 개 고를 수 있다. 예전 저장값(문자열)은 배열로 바꾼다
    tickets: Array.isArray(saved.tickets) ? saved.tickets : saved.ticket ? [saved.ticket] : [],
    roster: (saved.roster || []).map((id) => OP_BY_ID.get(id)).filter(Boolean),
    lastRecruit: null,
  };

  /** 저장된 필터에서 지금도 쓰는 항목만 가져온다(없어진 항목이 몰래 적용되지 않게). */
  function loadFilter(old = {}) {
    const filter = Core.emptyFilter();
    for (const key of Object.keys(filter)) if (old[key] !== undefined) filter[key] = old[key];
    return filter;
  }

  function save() {
    store.set(SAVE_KEY, {
      mode: state.mode,
      filter: state.filter,
      teamSize: state.teamSize,
      tickets: state.tickets,
      roster: state.roster.map((op) => op.id),
    });
  }

  // 필터 값 목록은 '현재 서버·콜라보 설정'에 맞는 전체 인원 기준으로 만든다
  const baseOperators = () =>
    OPS.filter(
      (op) =>
        (state.filter.includeCn || op.server !== 'cn_only') &&
        (state.filter.includeCollab || !op.collab),
    );
  const teamPool = () => Core.applyFilter(OPS, state.filter);
  // 통합전략은 클래스를 모집권(tickets)으로 고르므로 랜덤 편성에서 고른 클래스는 쓰지 않는다
  const recruitPool = () => Core.applyFilter(OPS, { ...state.filter, position: [] });

  // ---------- 그리기 ----------
  function opCard(op, { onClick, big } = {}) {
    const img = op.img
      ? el('img', { src: `images/ops/${op.id}.png`, alt: op.ko, loading: 'lazy' })
      : el(
          'div',
          {
            style:
              'aspect-ratio:1;display:grid;place-items:center;font-size:2.5rem;background:#2a2e36;color:#fff',
          },
          op.en[0],
        );
    return el(
      'div',
      {
        class: `op-card${big ? ' big' : ''}`,
        dataset: { r: op.rarity },
        onclick: onClick,
        title: `${op.ko} (${op.en})`,
      },
      img,
      el('span', { class: 'stars' }, '★'.repeat(op.rarity)),
      el('div', { class: 'name' }, op.ko),
      el('div', { class: 'meta' }, `${op.position} · ${op.faction}`),
    );
  }

  const chip = (label, on, onclick, title) =>
    el('button', { class: `chip${on ? ' on' : ''}`, type: 'button', 'aria-pressed': String(on), title, onclick }, label);
  const toggled = (list, value) =>
    list.includes(value) ? list.filter((x) => x !== value) : [...list, value];

  /** 클래스 줄: 두 탭이 같은 자리를 쓰되 고른 값은 탭마다 따로 기억한다. 비우면 전체. */
  function renderClasses() {
    const isMode = state.mode === 'is';
    const selected = isMode ? state.tickets : state.filter.position;
    const choose = (next) => {
      if (isMode) state.tickets = next;
      else state.filter.position = next;
      changed();
    };
    $('#classBox').replaceChildren(
      chip('전체', !selected.length, () => choose([])),
      ...Core.POSITIONS.map((p) =>
        chip(p, selected.includes(p), () => choose(toggled(selected, p))),
      ),
    );
  }

  function renderFilter() {
    const values = Core.fieldValues(baseOperators());
    const setField = (field, next) => {
      state.filter[field] = next;
      changed();
    };
    const row = (field, ...content) =>
      el('div', { class: 'filter-row' }, el('b', {}, Core.FIELDS[field].label), el('div', { class: 'chips' }, content.flat()));
    // 값이 적은 항목은 칩으로 바로, 많은 항목은 목록에서 골라 담는다
    const chipRow = (field) =>
      row(field, values[field].map(({ value }) =>
        chip(Core.FIELDS[field].show(value), state.filter[field].includes(value), () =>
          setField(field, toggled(state.filter[field], value)))));
    const selectRow = (field) => {
      const chosen = state.filter[field];
      const select = el(
        'select',
        { 'aria-label': `${Core.FIELDS[field].label} 추가`, onchange: (e) => setField(field, [...chosen, e.target.value]) },
        el('option', { value: '' }, chosen.length ? '+ 추가' : '전체'),
        values[field]
          .filter(({ value }) => !chosen.includes(value))
          .map(({ value, count }) => el('option', { value }, `${value} (${count})`)),
      );
      return row(field, select, chosen.map((value) =>
        chip(`${value} ×`, true, () => setField(field, toggled(chosen, value)), '눌러서 빼기')));
    };
    $('#filterBox').replaceChildren(
      chipRow('rarity'), chipRow('gender'), selectRow('faction'), selectRow('race'));
    $('#includeCn').checked = state.filter.includeCn;
    $('#includeCollab').checked = state.filter.includeCollab;
    const active = ['rarity', 'gender', 'faction', 'race'].filter((f) => state.filter[f].length).length
      + (state.filter.includeCn ? 1 : 0) + (state.filter.includeCollab ? 0 : 1);
    $('#filterCount').textContent = active ? `${active}개 적용 중` : '없음';
  }

  function renderPoolCount() {
    const count = state.mode === 'is'
      ? Core.recruitCandidates(recruitPool(), state.tickets, state.roster).length
      : teamPool().length;
    $('#poolCount').textContent = `후보 ${count}명`;
  }

  function renderTeam() {
    $('#teamPanel').classList.toggle('hidden', state.mode !== 'op' || !state.team.length);
    $('#teamCards').replaceChildren(
      ...state.team.map((op, i) =>
        opCard(op, {
          onClick() {
            const next = Core.rerollSlot(state.team, i, teamPool());
            if (!next) {
              toast('이 필터에 바꿀 수 있는 오퍼레이터가 없습니다');
              return;
            }
            state.team = next;
            renderTeam();
          },
        }),
      ),
    );
  }

  function renderRoster() {
    $('#rosterPanel').classList.toggle('hidden', state.mode !== 'is' || !state.roster.length);
    $('#recruitResult').replaceChildren(
      state.lastRecruit ? opCard(state.lastRecruit, { big: true }) : '',
    );
    $('#rosterCount').textContent = `${state.roster.length}명`;
    $('#rosterCards').replaceChildren(
      ...state.roster.map((op) =>
        opCard(op, {
          onClick() {
            state.roster = state.roster.filter((x) => x !== op);
            if (state.lastRecruit === op) state.lastRecruit = null;
            changed();
          },
        }),
      ),
    );
  }

  function render() {
    $$('#modeTabs button').forEach((b) =>
      b.classList.toggle('active', b.dataset.mode === state.mode),
    );
    $$('[data-only]').forEach((node) =>
      node.classList.toggle('hidden', node.dataset.only !== state.mode),
    );
    $('#pageTitle').textContent = state.mode === 'is' ? '통합 전략 뽑기' : '명일방주 랜덤 편성';
    renderClasses();
    renderFilter();
    renderPoolCount();
    renderTeam();
    renderRoster();
  }
  function changed() {
    save();
    render();
  }

  // ---------- 동작 ----------
  function drawTeam() {
    const team = Core.drawTeam(teamPool(), state.teamSize);
    if (!team) {
      toast(`후보가 부족해 ${state.teamSize}명을 뽑을 수 없습니다`);
      return;
    }
    state.team = team;
    renderTeam();
  }

  function recruit() {
    const op = Core.pickRecruit(recruitPool(), state.tickets, state.roster);
    if (!op) {
      toast('이 클래스와 필터에 남은 오퍼레이터가 없습니다');
      return;
    }
    state.lastRecruit = op;
    state.roster.push(op);
    changed();
  }

  function bindEvents() {
    $$('#modeTabs button').forEach((b) =>
      b.addEventListener('click', () => {
        state.mode = b.dataset.mode;
        history.replaceState(null, '', `#${state.mode}`);
        changed();
      }),
    );
    // 상단 '명일방주' 메뉴에서 같은 페이지의 다른 탭(#op/#is)을 고르면 바로 바꾼다
    window.addEventListener('hashchange', () => {
      const mode = hashMode();
      if (!mode || mode === state.mode) return;
      state.mode = mode;
      changed();
    });
    for (const key of ['includeCn', 'includeCollab'])
      $(`#${key}`).addEventListener('change', (e) => {
        state.filter[key] = e.target.checked;
        changed();
      });
    $('#resetFilter').addEventListener('click', () => {
      // 클래스 줄은 필터 칸 밖에 있으므로 그대로 둔다
      state.filter = { ...Core.emptyFilter(), position: state.filter.position };
      changed();
    });

    const sizeSelect = $('#teamSize');
    for (let n = 1; n <= 12; n++)
      sizeSelect.append(el('option', { value: n, selected: n === state.teamSize }, `${n}명`));
    sizeSelect.addEventListener('change', () => {
      state.teamSize = Number(sizeSelect.value);
      save();
    });
    $('#drawTeam').addEventListener('click', drawTeam);

    $('#recruit').addEventListener('click', recruit);
    $('#newRun').addEventListener('click', () => {
      if (!confirm('모집 목록을 비울까요?')) return;
      state.roster = [];
      state.lastRecruit = null;
      changed();
    });
  }

  bindEvents();
  render();
})();
