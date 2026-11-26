/* 명방 랜덤 편성 화면. 상태(state)를 바꾸고 render()로 다시 그리는 구조. */
(function () {
  'use strict';
  const { el, $, $$, store, toast } = Common;
  const Core = ArkCore;
  const OPS = window.ARK_OPERATORS;
  const OP_BY_ID = new Map(OPS.map((op) => [op.id, op]));
  const SAVE_KEY = 'ark-random-v2';

  const saved = store.get(SAVE_KEY, {});
  const state = {
    mode: location.hash === '#is' ? 'is' : location.hash === '#op' ? 'op' : saved.mode || 'op',
    filter: { ...Core.emptyFilter(), ...(saved.filter || {}) },
    missions: saved.missions || [],
    teamSize: saved.teamSize || 12,
    team: [],
    // 모집권 클래스는 여러 개 고를 수 있다. 예전 저장값(문자열)은 배열로 바꾼다
    tickets: Array.isArray(saved.tickets) ? saved.tickets : saved.ticket ? [saved.ticket] : [],
    roster: (saved.roster || []).map((id) => OP_BY_ID.get(id)).filter(Boolean),
    lastRecruit: null,
    openFolds: saved.openFolds || ['rarity', 'position'],
  };

  function save() {
    store.set(SAVE_KEY, {
      mode: state.mode,
      filter: state.filter,
      missions: state.missions,
      teamSize: state.teamSize,
      tickets: state.tickets,
      roster: state.roster.map((op) => op.id),
      openFolds: state.openFolds,
    });
  }

  // 미션 후보와 필터 칩 값은 '현재 서버·콜라보 설정'에 맞는 전체 인원 기준으로 만든다
  const baseOperators = () =>
    OPS.filter(
      (op) =>
        (state.filter.includeCn || op.server !== 'cn_only') &&
        (state.filter.includeCollab || !op.collab),
    );
  const currentPool = () => Core.applyFilter(OPS, state.filter);
  const opName = (id) => (OP_BY_ID.get(id) || { ko: id }).ko;
  const describe = (m) => Core.describe(m, opName(m.id));
  const FILTERABLE = new Set(['ban', 'only', 'mustNot']);
  const isFilterable = (m) => FILTERABLE.has(m.kind) || (m.kind === 'max' && m.count === 0);

  // ---------- 그리기 ----------
  function opCard(op, { onClick, big, tag } = {}) {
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
      tag ? el('span', { class: 'tag' }, tag) : null,
      el('div', { class: 'name' }, op.ko),
      el('div', { class: 'meta' }, `${op.position} · ${op.faction}`),
    );
  }

  function renderFilter() {
    const values = Core.fieldValues(baseOperators());
    const box = $('#filterBox');
    box.replaceChildren();
    for (const [field, info] of Object.entries(Core.FIELDS)) {
      const chosen = state.filter[field];
      const chips = values[field].map(({ value, count }) =>
        el(
          'span',
          {
            class: `chip${chosen.map(String).includes(String(value)) ? ' on' : ''}`,
            onclick() {
              const list = state.filter[field];
              const i = list.map(String).indexOf(String(value));
              if (i >= 0) list.splice(i, 1);
              else list.push(value);
              changed();
            },
          },
          `${info.show(value)} ${count}`,
        ),
      );
      const details = el(
        'details',
        { class: 'fold', open: state.openFolds.includes(field) },
        el(
          'summary',
          {},
          el(
            'span',
            {},
            info.label,
            ' ',
            el(
              'span',
              { class: 'count-badge' },
              chosen.length ? `${chosen.length}개 선택` : '전체',
            ),
          ),
        ),
        el(
          'div',
          { class: 'fold-body' },
          el(
            'div',
            { class: 'row', style: 'margin-bottom:.35rem' },
            el(
              'button',
              {
                class: 'btn small',
                type: 'button',
                onclick() {
                  state.filter[field] = values[field].map((x) => x.value);
                  changed();
                },
              },
              '전부 선택',
            ),
            el(
              'button',
              {
                class: 'btn small',
                type: 'button',
                onclick() {
                  state.filter[field] = [];
                  changed();
                },
              },
              '해제(=전체)',
            ),
          ),
          el('div', { class: 'chips' }, chips),
        ),
      );
      details.addEventListener('toggle', () => {
        state.openFolds = details.open
          ? [...new Set([...state.openFolds, field])]
          : state.openFolds.filter((f) => f !== field);
        save();
      });
      box.append(details);
    }
    $('#includeCn').checked = state.filter.includeCn;
    $('#includeCollab').checked = state.filter.includeCollab;
    const excluded = state.filter.excludeIds;
    $('#excludeBox').replaceChildren(
      excluded.length
        ? el(
            'div',
            {},
            el('div', { class: 'muted' }, '제외한 오퍼레이터 (눌러서 되살리기)'),
            el(
              'div',
              { class: 'chips' },
              excluded.map((id) =>
                el(
                  'span',
                  {
                    class: 'chip off-hard',
                    onclick() {
                      state.filter.excludeIds = excluded.filter((x) => x !== id);
                      changed();
                    },
                  },
                  opName(id),
                ),
              ),
            ),
          )
        : '',
    );
    $('#poolCount').textContent = `후보 ${currentPool().length}명`;
    renderOpClasses();
  }

  function renderMissions() {
    const list = $('#missionList');
    list.replaceChildren(
      ...state.missions.map((m, i) =>
        el(
          'li',
          {
            class:
              m.kind === 'ban' || m.kind === 'mustNot'
                ? 'ban'
                : m.kind === 'min' || m.kind === 'must'
                  ? 'need'
                  : '',
          },
          el('span', {}, describe(m)),
          isFilterable(m)
            ? el(
                'button',
                {
                  class: 'btn small',
                  type: 'button',
                  onclick() {
                    applyToFilter([m]);
                  },
                },
                '필터에 적용',
              )
            : null,
          el(
            'button',
            {
              class: 'btn small danger',
              type: 'button',
              title: '미션 삭제',
              onclick() {
                state.missions.splice(i, 1);
                changed();
              },
            },
            '×',
          ),
        ),
      ),
    );
    if (!state.missions.length)
      list.append(el('li', {}, el('span', { class: 'muted' }, '미션 없음')));
    $('#missionPoolInfo').textContent = `가능한 미션 종류 ${missionPool().length}가지`;
  }

  function renderTeam() {
    $('#teamCards').replaceChildren(
      ...state.team.map((op, i) =>
        opCard(op, {
          tag: state.missions.some((m) => m.kind === 'must' && m.id === op.id) ? '미션' : null,
          onClick() {
            const next = Core.rerollSlot(state.team, i, currentPool(), state.missions);
            if (next) {
              state.team = next;
              renderTeam();
            } else toast('조건을 지키며 바꿀 수 있는 오퍼레이터가 없습니다');
          },
        }),
      ),
    );
    const checks = state.team.length
      ? state.missions.map((m) => {
          const ok = Core.satisfies(state.team, m, true);
          return el(
            'li',
            {},
            el('span', {}, describe(m)),
            el('b', { class: ok ? 'check-ok' : 'check-bad' }, ok ? '달성' : '실패'),
          );
        })
      : [];
    $('#missionCheck').replaceChildren(...checks);
  }

  function renderIS() {
    $('#ticketBox').replaceChildren(
      ...classChips(state.tickets, (next) => {
        state.tickets = next;
        save();
        renderIS();
      }),
    );
    $('#recruitResult').replaceChildren(
      state.lastRecruit ? opCard(state.lastRecruit, { big: true }) : '',
    );
    $('#rosterCount').textContent = `${state.roster.length}명`;
    $('#rosterCards').replaceChildren(
      ...state.roster.map((op) =>
        opCard(op, {
          onClick() {
            state.roster = state.roster.filter((x) => x !== op);
            save();
            renderIS();
          },
        }),
      ),
    );
  }

  /**
   * 클래스 칩 줄: '전체' + 8개 클래스. 여러 개를 켤 수 있고, 아무것도 안 켜면 전체.
   * 통합전략 모집권과 랜덤 편성 위쪽 줄이 같은 모양을 쓴다.
   */
  function classChips(selected, onChange) {
    const all = el(
      'span',
      {
        class: `chip${selected.length ? '' : ' on'}`,
        onclick() {
          onChange([]);
        },
      },
      '전체',
    );
    return [
      all,
      ...Core.POSITIONS.map((p) =>
        el(
          'span',
          {
            class: `chip${selected.includes(p) ? ' on' : ''}`,
            onclick() {
              onChange(selected.includes(p) ? selected.filter((x) => x !== p) : [...selected, p]);
            },
          },
          p,
        ),
      ),
    ];
  }

  // 랜덤 편성 위쪽 클래스 줄은 필터의 '클래스' 항목과 같은 값을 쓴다(한쪽을 바꾸면 다른 쪽도 바뀜)
  function renderOpClasses() {
    $('#opClassBox').replaceChildren(
      ...classChips(state.filter.position, (next) => {
        state.filter.position = next;
        changed();
      }),
    );
  }

  function renderMode() {
    $$('#modeTabs button').forEach((b) =>
      b.classList.toggle('active', b.dataset.mode === state.mode),
    );
    $('#opPanel').classList.toggle('hidden', state.mode !== 'op');
    $('#isPanel').classList.toggle('hidden', state.mode !== 'is');
  }

  function render() {
    renderMode();
    renderFilter();
    renderMissions();
    renderTeam();
    renderIS();
  }
  function changed() {
    save();
    renderFilter();
    renderMissions();
  }

  // ---------- 동작 ----------
  let cachedPool = null;
  let cachedPoolKey = '';
  function missionPool() {
    const key = `${state.filter.includeCn}|${state.filter.includeCollab}`;
    if (key !== cachedPoolKey) {
      cachedPool = Core.buildMissionPool(baseOperators());
      cachedPoolKey = key;
    }
    return cachedPool;
  }

  function applyToFilter(missions) {
    const usable = missions.filter(isFilterable);
    if (!usable.length) {
      toast('필터로 옮길 수 있는 미션이 없습니다');
      return;
    }
    state.filter = Core.applyMissionsToFilter(
      state.filter,
      usable,
      Core.fieldValues(baseOperators()),
    );
    changed();
    toast(`미션 ${usable.length}개를 필터에 적용했습니다`);
  }

  const teamSizeForMissions = () => (state.mode === 'is' ? 1 : state.teamSize);

  function bindEvents() {
    $$('#modeTabs button').forEach((b) =>
      b.addEventListener('click', () => {
        state.mode = b.dataset.mode;
        history.replaceState(null, '', state.mode === 'is' ? '#is' : '#');
        save();
        renderMode();
      }),
    );
    // 상단 '명일방주' 메뉴에서 같은 페이지의 다른 탭(#op/#is)을 고르면 바로 바꾼다
    window.addEventListener('hashchange', () => {
      const mode = location.hash === '#is' ? 'is' : location.hash === '#op' ? 'op' : null;
      if (mode && mode !== state.mode) { state.mode = mode; save(); renderMode(); }
    });
    $('#includeCn').addEventListener('change', (e) => {
      state.filter.includeCn = e.target.checked;
      changed();
    });
    $('#includeCollab').addEventListener('change', (e) => {
      state.filter.includeCollab = e.target.checked;
      changed();
    });
    $('#resetFilter').addEventListener('click', () => {
      state.filter = Core.emptyFilter();
      changed();
    });
    $('#foldAll').addEventListener('click', () => {
      state.openFolds = [];
      save();
      renderFilter();
    });

    const sizeSelect = $('#teamSize');
    for (let n = 1; n <= 12; n++)
      sizeSelect.append(el('option', { value: n, selected: n === state.teamSize }, `${n}명`));
    sizeSelect.addEventListener('change', () => {
      state.teamSize = Number(sizeSelect.value);
      save();
    });

    $('#drawTeam').addEventListener('click', () => {
      const pool = currentPool();
      if (pool.length < state.teamSize) {
        toast(`후보가 ${pool.length}명뿐이라 ${state.teamSize}명을 뽑을 수 없습니다`);
        return;
      }
      const result = Core.drawTeam(pool, OPS, state.teamSize, state.missions);
      if (!result.ok) {
        toast('미션과 필터를 동시에 만족하는 편성을 찾지 못했습니다');
        return;
      }
      state.team = result.team;
      renderTeam();
    });

    $('#rollMissions').addEventListener('click', () => {
      const count = Number($('#missionCount').value);
      // 통합전략은 1명씩 모집하므로 '최소 n명' 미션 대신 필터형 미션 위주로 준다
      const pool =
        state.mode === 'is'
          ? missionPool().filter((m) => m.kind !== 'min' && m.kind !== 'must')
          : missionPool();
      const picked = Core.randomMissions(pool, count, currentPool(), OPS, teamSizeForMissions());
      if (!picked.length) {
        toast('지금 필터로 가능한 미션 조합을 찾지 못했습니다');
        return;
      }
      state.missions = picked;
      changed();
    });
    $('#clearMissions').addEventListener('click', () => {
      state.missions = [];
      changed();
      renderTeam();
    });
    $('#applyAllMissions').addEventListener('click', () => applyToFilter(state.missions));

    // 직접 만들기
    $('#opNames').append(...OPS.map((op) => el('option', { value: op.ko })));
    const fieldSelect = $('#mkField');
    for (const [field, info] of Object.entries(Core.FIELDS))
      fieldSelect.append(el('option', { value: field }, info.label));
    const fillValues = () => {
      const values = Core.fieldValues(baseOperators())[fieldSelect.value];
      $('#mkValue').replaceChildren(
        ...values.map(({ value, count }) =>
          el('option', { value }, `${Core.FIELDS[fieldSelect.value].show(value)} (${count})`),
        ),
      );
    };
    fieldSelect.addEventListener('change', fillValues);
    fillValues();
    const syncBuilder = () => {
      const kind = $('#mkKind').value;
      $('#mkOpRow').classList.toggle('hidden', kind !== 'must' && kind !== 'mustNot');
      $('#mkCondRow').classList.toggle(
        'hidden',
        kind === 'must' || kind === 'mustNot' || kind === 'uniqueClass',
      );
      $('#mkCount').classList.toggle('hidden', kind !== 'min' && kind !== 'max');
    };
    $('#mkKind').addEventListener('change', syncBuilder);
    syncBuilder();
    $('#mkAdd').addEventListener('click', () => {
      const kind = $('#mkKind').value;
      let mission;
      if (kind === 'must' || kind === 'mustNot') {
        const name = $('#mkOp').value.trim();
        const op = OPS.find((o) => o.ko === name || o.en.toLowerCase() === name.toLowerCase());
        if (!op) {
          toast('그런 이름의 오퍼레이터가 없습니다');
          return;
        }
        mission = { kind, id: op.id };
      } else if (kind === 'uniqueClass') {
        mission = { kind };
      } else {
        const field = fieldSelect.value;
        const raw = $('#mkValue').value;
        mission = { kind, field, value: field === 'rarity' ? Number(raw) : raw };
        if (kind === 'min' || kind === 'max')
          mission.count = Math.max(0, Math.min(12, Number($('#mkCount').value) || 0));
      }
      state.missions.push(mission);
      changed();
    });

    // 통합전략
    $('#recruit').addEventListener('click', () => {
      // 통합전략은 모집권이 클래스를 정하므로, 필터의 클래스 선택은 무시한다
      const pool = Core.applyFilter(OPS, { ...state.filter, position: [] });
      const op = Core.pickRecruit(pool, state.tickets, state.roster, state.missions);
      if (!op) {
        toast('이 모집권으로 모집할 수 있는 오퍼레이터가 없습니다');
        return;
      }
      state.lastRecruit = op;
      state.roster.push(op);
      save();
      renderIS();
    });
    $('#newRun').addEventListener('click', () => {
      if (!confirm('모집 목록을 비우고 초기화 시작할까요?')) return;
      state.roster = [];
      state.lastRecruit = null;
      save();
      renderIS();
    });
  }

  bindEvents();
  render();
})();
