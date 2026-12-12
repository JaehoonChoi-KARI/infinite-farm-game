// Menu screens in the DOM: the title and the three save slots.

import { VERSION, fmt, tierOf, CROPS } from './data.js';
import { listSlots, deleteSlot } from './save.js';
import { sfx } from './audio.js';
import { cropIcon, workerIcon } from './sprites.js';

const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};

function hours(sec) {
  const m = Math.floor(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`;
}

export const SCREENS = {
  title(game) {
    const root = el('div', 'screen title-screen');
    const parade = el('div', 'parade');
    for (const k of [0, 1, 2, 3, 4, 7, 9, 10, 11]) parade.append(cropIcon(k, 56));
    root.append(
      el('div', 'title-sun'),
      el('h1', 'game-title', '<span>Infinite</span> <span>Farm</span> <span>Game</span>'),
      el('p', 'tagline', '수확해서 머지하라!'),
      parade,
    );
    const start = el('button', 'btn btn-main btn-start', '🌱 시작하기');
    start.dataset.act = 'start';
    const ver = el('button', 'btn btn-ver', `v${VERSION} · 업데이트 확인`);
    ver.dataset.act = 'version';
    const crew = el('div', 'title-crew');
    for (const t of ['planter', 'waterer', 'harvester', 'merger', 'robot']) crew.append(workerIcon(t, 64));
    root.append(start, crew, ver);
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'start') { sfx.confirm(); game.show('slots'); }
      if (b.dataset.act === 'version') { b.textContent = '확인 중…'; game.checkForUpdate(); }
    });
    return { el: root, music: 'title' };
  },

  slots(game) {
    const root = el('div', 'screen slots-screen');
    root.append(el('h2', 'screen-title', '🏡 어느 농장에서 할까요?'));
    const list = el('div', 'slot-list');
    root.append(list);
    const back = el('button', 'btn btn-back', '◀ 처음으로');
    back.dataset.act = 'back';
    root.append(back);
    let confirmDel = 0;
    const fill = () => {
      list.innerHTML = '';
      listSlots().forEach((s, k) => {
        const n = k + 1;
        const card = el('div', `slot ${s ? 'used' : 'empty'}`);
        if (s) {
          const best = s.cells.reduce((m, c) => (c && c.s > m ? c.s : m), 0);
          const pic = el('div', 'slot-pic');
          pic.append(cropIcon(best, 64));
          card.append(pic, el('div', 'slot-info', `
            <b>농장 ${n}</b>
            <span class="tier tier-${tierOf(s.level).key}">${tierOf(s.level).name} Lv ${s.level}</span>
            <span>💰 ${fmt(s.money)} · 👨‍🌾 ${s.workers.length}명</span>
            <small>플레이 ${hours(s.stats.playSec)} · 제일 큰 채소 ${CROPS[best].name}</small>`));
          const go = el('button', 'btn btn-main', '이어 하기 ▶');
          go.dataset.act = `open:${n}`;
          const del = el('button', 'btn btn-del', confirmDel === n ? '정말 지울까요?' : '🗑️');
          del.dataset.act = `del:${n}`;
          if (confirmDel === n) del.classList.add('sure');
          card.append(go, del);
        } else {
          card.append(el('div', 'slot-pic', '🌱'), el('div', 'slot-info', `<b>농장 ${n}</b><span>비어 있어요</span>`));
          const go = el('button', 'btn btn-main', '새로 시작 ✨');
          go.dataset.act = `open:${n}`;
          card.append(go);
        }
        list.append(card);
      });
    };
    fill();
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const [a, v] = b.dataset.act.split(':');
      if (a === 'back') { sfx.select(); game.show('title'); }
      if (a === 'open') { sfx.confirm(); game.openSlot(+v); }
      if (a === 'del') {
        if (confirmDel === +v) { deleteSlot(+v); confirmDel = 0; sfx.denied(); } else { confirmDel = +v; sfx.select(); }
        fill();
      }
    });
    return { el: root, music: 'title' };
  },
};
