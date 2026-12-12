(() => {
  'use strict';

  // ======================== КОНСТАНТЫ ========================
  const rates = { plastic: 20, paper: 10, glass: 15, metal: 25 };
  const labels = { plastic: 'Пластик', paper: 'Макулатура', glass: 'Стекло', metal: 'Металл' };
  const events = [
    { id: 'cleanup', title: 'Уборка территории', where: 'Центральный парк', points: 50 },
    { id: 'workshop', title: 'Экомастерская', where: 'Экомастерская, участок №4', points: 30 },
    { id: 'paperday', title: 'День сбора макулатуры', where: 'ЭкоХаб, участок №3', points: 30 }
  ];
  const offers = [
    { id: 'five', title: 'Пятёрочка', detail: 'Купон на скидку 5%', price: 300 },
    { id: 'perek', title: 'Перекрёсток', detail: 'Скидка на экологичные товары', price: 350 },
    { id: 'vkus', title: 'ВкусВилл', detail: 'Скидка на покупку', price: 400 },
    { id: 'coffee', title: 'Кофейня микрорайона', detail: 'Скидка на напиток', price: 150 }
  ];

  // ======================== СОСТОЯНИЕ ========================
  let db = { users: [], requests: [], ledger: [], redemptions: [] };
  let tab = 'home';
  let period = 'all';
  let admin = false;
  let activeUserId = null;

  // ======================== УТИЛИТЫ ========================
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = d => new Date(d).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  const user = () => db.users.find(x => x.id === activeUserId);
  const money = uid => db.ledger.filter(x => x.user_id === uid).reduce((n, x) => n + x.delta, 0);
  const earned = (uid, monthly = false) => db.ledger.filter(x => x.user_id === uid && x.delta > 0 && (!monthly || x.created_at.slice(0, 7) === new Date().toISOString().slice(0, 7))).reduce((n, x) => n + x.delta, 0);
  const fullName = u => (u.public_name ? u.fio : 'Участник №' + u.id);
  const btn = (text, action, extra = '') => `<button class="btn ${extra}" data-action="${action}">${text}</button>`;

  const notify = msg => {
    const n = $('toast');
    n.textContent = msg;
    n.classList.add('show');
    clearTimeout(notify.t);
    notify.t = setTimeout(() => n.classList.remove('show'), 3500);
  };

  // ======================== API-ХЕЛПЕРЫ ========================
  async function api(path, method = 'GET', body) {
    const opts = { method, headers: { 'Content-Type': 'application/json' } };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(path, opts);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Ошибка сети' }));
      throw new Error(err.error || 'Ошибка запроса');
    }
    return res.json();
  }

  async function loadAll() {
    try {
      const [users, requests, ledger, redemptions] = await Promise.all([
        api('/api/users'),
        api('/api/requests'),
        api('/api/ledger'),
        api('/api/redemptions')
      ]);
      db = { users, requests, ledger, redemptions };
      if (activeUserId && !db.users.find(u => u.id === activeUserId)) {
        activeUserId = null;
      }
    } catch (err) {
      notify('Не удалось загрузить данные с сервера');
      console.error(err);
    }
  }

  // ======================== НАВИГАЦИЯ ========================
  function initNav() {
    const tabs = [
      ['home', 'Главная'], ['drop', 'Сдать вторсырьё'], ['rating', 'Рейтинг'],
      ['events', 'Мероприятия'], ['rewards', 'Бонусы'], ['history', 'История'], ['admin', 'Администратор']
    ];
    $('nav').innerHTML = tabs.map(([k, v]) => `<button class="tab ${tab === k ? 'active' : ''}" data-nav="${k}">${v}</button>`).join('');
  }

  // ======================== ЭКРАНЫ ========================
  function registration() {
    return `
      <section class="card">
        <h2>Регистрация жителя</h2>
        <form id="register">
          <div class="field"><label>ФИО полностью</label><input name="fio" placeholder="Иван Иванов Иванович" required></div>
          <div class="grid2">
            <div class="field"><label>Дом</label><input name="house" required></div>
            <div class="field"><label>Квартира</label><input name="flat" required></div>
          </div>
          <div class="field"><label>Телефон</label><input name="phone" type="tel" required></div>
          <label class="check"><input name="publicName" type="checkbox"> Показывать ФИО в рейтинге</label>
          <button class="btn" type="submit">Зарегистрироваться</button>
        </form>
      </section>
    `;
  }

  function authScreen() {
    return `
      <section class="card">
        <h2>Выберите жителя</h2>
        <div class="field">
          <select id="pickAccount">
            ${db.users.map(u => `<option value="${u.id}">${esc(u.fio)} · дом ${esc(u.house)}</option>`).join('')}
          </select>
        </div>
        <div class="btnline">
          <button class="btn" data-action="useAccount">Открыть</button>
          <button class="btn outline" data-action="newAccount">Добавить жителя</button>
        </div>
      </section>
    `;
  }

  function dashboard(u) {
    const recent = db.ledger.filter(l => l.user_id === u.id).slice(0, 5);
    return `
      <section class="card hero">
        <div class="muted">Баланс · ${esc(u.fio)}</div>
        <div class="amount">${money(u.id)} <span>экобаллов</span></div>
        <div class="small">Дом ${esc(u.house)} · Квартира ${esc(u.flat)}</div>
      </section>
      <div class="grid3">
        <section class="card"><div class="statlabel">Заработано всего</div><div class="kpi">${earned(u.id)}</div></section>
        <section class="card"><div class="statlabel">Подтверждено</div><div class="kpi">${db.requests.filter(r => r.user_id === u.id && r.status === 'approved').length}</div></section>
        <section class="card"><div class="statlabel">На проверке</div><div class="kpi">${db.requests.filter(r => r.user_id === u.id && r.status === 'pending').length}</div></section>
      </div>
      <section class="card">
        <h2>Быстрые действия</h2>
        <div class="btnline">
          ${btn('♻ Сдать вторсырьё', 'go:drop')}
          ${btn('📅 Мероприятия', 'go:events', 'outline')}
          ${btn('🎟 Магазин бонусов', 'go:rewards', 'outline')}
        </div>
      </section>
      <section class="card">
        <h2>Последние операции</h2>
        ${recent.length ? recent.map(l => `
          <div class="item row">
            <span>${esc(l.reason)}<div class="small muted">${fmt(l.created_at)}</div></span>
            <strong style="color:${l.delta > 0 ? '#178950' : '#bd4b3d'}">${l.delta > 0 ? '+' : ''}${l.delta}</strong>
          </div>
        `).join('') : '<div class="empty">Операций пока нет</div>'}
      </section>
    `;
  }

  function drop(u) {
    return `
      <section class="card">
        <h2>Сдать вторсырьё</h2>
        <form id="dropForm">
          <div class="field">
            <label>Материал</label>
            <select name="material">
              ${Object.keys(rates).map(k => `<option value="${k}">${labels[k]} · ${rates[k]} баллов/кг</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>Вес, кг</label><input type="number" name="weight" min="0.1" max="300" step="0.1" value="1" required></div>
          <button class="btn" type="submit">Отправить на подтверждение</button>
        </form>
      </section>
      <section class="card">
        <h3>Мои заявки</h3>
        ${db.requests.filter(r => r.user_id === u.id && r.type === 'drop').map(r => `
          <div class="item">
            <div class="row">
              <strong>${esc(labels[r.material])}, ${esc(r.weight)} кг</strong>
              <span class="pill">${r.status === 'approved' ? 'Подтверждено' : r.status === 'rejected' ? 'Отклонено' : 'Ожидает'}</span>
            </div>
            <div class="small muted">${fmt(r.created_at)} · ${r.points} баллов</div>
          </div>
        `).join('') || '<div class="empty">Заявок пока нет</div>'}
      </section>
    `;
  }

  function ranking() {
    const monthly = period === 'month';
    const sorted = [...db.users].sort((a, b) => earned(b.id, monthly) - earned(a.id, monthly));
    const houses = {};
    db.users.forEach(u => {
      const h = u.house.trim();
      if (!houses[h]) houses[h] = { house: h, score: 0, people: 0 };
      houses[h].score += earned(u.id, monthly);
      houses[h].people++;
    });

    return `
      <section class="card">
        <div class="headingline">
          <h2>Рейтинг микрорайона</h2>
          <div class="segment">
            <button class="${!monthly ? 'active' : ''}" data-period="all">За всё время</button>
            <button class="${monthly ? 'active' : ''}" data-period="month">За месяц</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="rank">
            <thead><tr><th>Место</th><th>Житель</th><th>Дом</th><th class="num">Баллы</th></tr></thead>
            <tbody>
              ${sorted.map((u, i) => `
                <tr><td>${i + 1}</td><td>${esc(fullName(u))}</td><td>${esc(u.house)}</td><td class="num"><b>${earned(u.id, monthly)}</b></td></tr>
              `).join('') || '<tr><td colspan="4">Нет участников</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
      <section class="card">
        <h2>Рейтинг домов</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Дом</th><th>Жителей</th><th class="num">Всего</th><th class="num">На жителя</th></tr></thead>
            <tbody>
              ${Object.values(houses).sort((a, b) => b.score / b.people - a.score / a.people).map(h => `
                <tr><td>Дом ${esc(h.house)}</td><td>${h.people}</td><td class="num">${h.score}</td><td class="num"><b>${Math.round(h.score / h.people)}</b></td></tr>
              `).join('') || '<tr><td colspan="4">Нет данных</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function eventsView(u) {
    return `
      <section class="card">
        <h2>Экологические мероприятия</h2>
        ${events.map(v => {
          const rr = db.requests.find(r => r.user_id === u.id && r.type === 'event' && r.event_id === v.id && r.status !== 'rejected');
          const status = rr ? `<span class="pill">${rr.status === 'approved' ? 'Участие подтверждено' : 'Запись оформлена'}</span>` : `<button class="btn sm" data-action="event:${v.id}">Записаться</button>`;
          return `
            <div class="item">
              <div class="row wrap">
                <div><h3>${esc(v.title)}</h3><div class="small muted">${esc(v.where)} · +${v.points} баллов</div></div>
                ${status}
              </div>
            </div>
          `;
        }).join('')}
      </section>
    `;
  }

  function rewards(u) {
    return `
      <section class="card">
        <div class="headingline">
          <h2>Магазин бонусов</h2>
          <span class="pill">Баланс: ${money(u.id)} баллов</span>
        </div>
        <div class="grid2">
          ${offers.map(o => `
            <article class="card" style="box-shadow:none">
              <h3>${esc(o.title)}</h3>
              <p>${esc(o.detail)}</p>
              <div class="row wrap">
                <span class="pill">${o.price} баллов</span>
                <button class="btn sm" data-action="reward:${o.id}" ${money(u.id) < o.price ? 'disabled' : ''}>Обменять</button>
              </div>
            </article>
          `).join('')}
        </div>
      </section>
      <section class="card">
        <h3>Мои заявки на бонусы</h3>
        ${db.redemptions.filter(r => r.user_id === u.id).map(r => `
          <div class="item row wrap">
            <div><strong>${esc(r.name)}</strong><div class="small muted">${fmt(r.created_at)} · ${r.price} баллов</div></div>
            <span class="pill">Купон №${esc(r.id)}</span>
          </div>
        `).join('') || '<div class="empty">Обменов пока нет</div>'}
      </section>
    `;
  }

  function history(u) {
    return `
      <section class="card">
        <h2>История экобаллов</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Дата</th><th>Операция</th><th class="num">Баллы</th></tr></thead>
            <tbody>
              ${db.ledger.filter(x => x.user_id === u.id).map(x => `
                <tr><td>${fmt(x.created_at)}</td><td>${esc(x.reason)}</td><td class="num">${x.delta > 0 ? '+' : ''}${x.delta}</td></tr>
              `).join('') || '<tr><td colspan="3">Нет операций</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function adminView() {
    if (!admin) {
      return `
        <section class="card">
          <h2>Панель администратора</h2>
          <form id="adminAuth">
            <div class="field"><label>PIN</label><input name="pin" type="password" required placeholder="2468"></div>
            <button class="btn">Открыть</button>
          </form>
        </section>
      `;
    }
    const pending = db.requests.filter(x => x.status === 'pending');
    return `
      <section class="card">
        <div class="headingline">
          <h2>Проверка заявок</h2>
          <button class="btn outline sm" data-action="logoutAdmin">Закрыть доступ</button>
        </div>
        ${pending.map(r => {
          const u = db.users.find(x => x.id === r.user_id);
          const desc = r.type === 'drop' ? `${esc(labels[r.material])} — ${esc(r.weight)} кг` : `Участие: ${esc(r.event_id)}`;
          return `
            <div class="item">
              <div class="row wrap">
                <div>
                  <strong>${esc(u?.fio || 'Неизвестный')}</strong>
                  <div class="small muted">Дом ${esc(u?.house)} · ${fmt(r.created_at)}</div>
                  <div>${desc} · <b>+${r.points}</b></div>
                </div>
                <div class="btnline">
                  <button class="btn sm" data-action="approve:${r.id}">Подтвердить</button>
                  <button class="btn warn sm" data-action="reject:${r.id}">Отклонить</button>
                </div>
              </div>
            </div>
          `;
        }).join('') || '<div class="empty">Заявок нет</div>'}
      </section>
      <section class="card">
        <h3>Демо-данные и сброс</h3>
        <div class="btnline">
          <button class="btn outline" data-action="seed">Добавить тестовые данные</button>
          <button class="btn warn" data-action="reset">Удалить всё</button>
        </div>
      </section>
    `;
  }

  // ======================== РЕНДЕР ========================
  function render() {
    initNav();
    const u = user();
    $('who').textContent = u ? u.fio : 'Житель не выбран';
    $('switchBtn').style.display = db.users.length ? '' : 'none';

    if (!u) {
      $('main').innerHTML = db.users.length ? authScreen() : registration();
      $('side').innerHTML = `<section class="card"><h3>Как работает ЭкоБот</h3><p>1. Регистрация.</p><p>2. Заявка на сдачу.</p><p>3. Подтверждение.</p><p>4. Баллы в рейтинг.</p></section>`;
      return;
    }

    const view = tab === 'home' ? dashboard(u)
      : tab === 'drop' ? drop(u)
      : tab === 'rating' ? ranking()
      : tab === 'events' ? eventsView(u)
      : tab === 'rewards' ? rewards(u)
      : tab === 'history' ? history(u)
      : adminView();

    $('main').innerHTML = view;
    $('side').innerHTML = `
      <section class="card">
        <h3>Профиль</h3>
        <strong>${esc(u.fio)}</strong>
        <div class="small muted">Дом ${esc(u.house)} · кв. ${esc(u.flat)}</div>
        <hr class="divider">
        <div class="row"><span>Баланс</span><b>${money(u.id)}</b></div>
        <div class="row"><span>Заработано</span><b>${earned(u.id)}</b></div>
        <div class="row"><span>За месяц</span><b>${earned(u.id, true)}</b></div>
        <hr class="divider">
        <label class="check"><input type="checkbox" id="visibility" ${u.public_name ? 'checked' : ''}> Показывать ФИО</label>
      </section>
    `;
  }

  // ======================== ОБРАБОТЧИКИ ========================
  document.addEventListener('click', async ev => {
    const t = ev.target.closest('[data-nav],[data-action]');
    if (!t) return;
    if (t.dataset.nav) {
      tab = t.dataset.nav;
      render();
    } else {
      await action(t.dataset.action);
    }
  });

  document.addEventListener('submit', async ev => {
    if (!['register', 'dropForm', 'adminAuth'].includes(ev.target.id)) return;
    ev.preventDefault();
    const f = new FormData(ev.target);

    if (ev.target.id === 'register') {
      const fio = String(f.get('fio')).trim().replace(/\s+/g, ' ');
      if (fio.split(' ').length !== 3) return notify('Нужны ФИО полностью (3 слова)');
      try {
        const newUser = await api('/api/register', 'POST', {
          fio,
          house: String(f.get('house')).trim(),
          flat: String(f.get('flat')).trim(),
          phone: String(f.get('phone')).trim(),
          publicName: f.has('publicName')
        });
        activeUserId = newUser.id;
        await loadAll();
        tab = 'home';
        render();
        notify('Регистрация выполнена');
      } catch (err) {
        notify(err.message);
      }
    } else if (ev.target.id === 'dropForm') {
      const material = f.get('material');
      const weight = Number(f.get('weight'));
      if (!(material in rates) || weight < 0.1 || weight > 300) return;
      try {
        await api('/api/requests', 'POST', {
          userId: user().id, type: 'drop', material, weight,
          points: Math.round(weight * rates[material])
        });
        await loadAll();
        notify('Заявка отправлена');
        render();
      } catch (err) {
        notify(err.message);
      }
    } else if (ev.target.id === 'adminAuth') {
      if (f.get('pin') === '2468') { admin = true; render(); }
      else notify('Неверный PIN');
    }
  });

  document.addEventListener('change', async ev => {
    if (ev.target.id === 'visibility' && user()) {
      await api('/api/users/' + user().id, 'PATCH', { publicName: ev.target.checked }).catch(() => {});
      user().public_name = ev.target.checked;
      render();
    }
  });

  document.addEventListener('click', async ev => {
    if (ev.target.id === 'switchBtn') {
      activeUserId = null;
      render();
    }
    if (ev.target.dataset.period) {
      period = ev.target.dataset.period;
      render();
    }
  });

  // ======================== ДЕЙСТВИЯ ========================
  async function action(v) {
    const u = user();
    if (v.startsWith('go:')) { tab = v.split(':')[1]; render(); return; }
    if (v === 'newAccount') { activeUserId = null; render(); return; }
    if (v === 'useAccount') {
      activeUserId = Number($('pickAccount').value);
      tab = 'home'; render(); return;
    }
    if (v.startsWith('event:')) {
      const ev = events.find(x => x.id === v.split(':')[1]);
      if (!ev) return;
      await api('/api/requests', 'POST', { userId: u.id, type: 'event', eventId: ev.id, points: ev.points });
      await loadAll();
      notify('Запись создана'); render(); return;
    }
    if (v.startsWith('reward:')) {
      const o = offers.find(x => x.id === v.split(':')[1]);
      if (!o || money(u.id) < o.price) return;
      if (!confirm(`Списать ${o.price} баллов?`)) return;
      await api('/api/redemptions', 'POST', { userId: u.id, name: o.title, price: o.price });
      await loadAll();
      notify('Купон создан'); render(); return;
    }
    if (v === 'logoutAdmin') { admin = false; render(); return; }
    if (v.startsWith('approve:') || v.startsWith('reject:')) {
      if (!admin) return;
      const [op, rid] = v.split(':');
      await api('/api/requests/' + rid, 'PATCH', { status: op === 'approve' ? 'approved' : 'rejected' });
      await loadAll();
      notify(op === 'approve' ? 'Баллы начислены' : 'Отклонено'); render(); return;
    }
    if (v === 'seed') {
      for (const [fio, house, score] of [['Иван Иван Иванович','1',850],['Петров Пётр Сергеевич','2',790],['Смирнова Анна Викторовна','5',740]]) {
        try {
          const nu = await api('/api/register', 'POST', { fio, house, flat: '—', phone: '—', publicName: true });
          await api('/api/ledger', 'POST', { userId: nu.id, delta: score, reason: 'Демо-начисление' });
        } catch(e) {}
      }
      await loadAll(); notify('Тестовые данные добавлены'); render(); return;
    }
    if (v === 'reset') {
      if (!confirm('Удалить ВСЕ данные?')) return;
      await api('/api/reset', 'DELETE');
      activeUserId = null; await loadAll(); notify('Данные удалены'); render(); return;
    }
  }

  // ======================== ФОНОВЫЕ ЧАСТИЦЫ ========================
  function initBackgroundParticles() {
    const pc = $('bg-particles');
    if (pc) for (let i = 0; i < 18; i++) {
      const p = document.createElement('div');
      p.className = 'bg-particle';
      const s = Math.random() * 12 + 4;
      p.style.width = s + 'px'; p.style.height = s + 'px';
      p.style.left = Math.random() * 100 + '%';
      p.style.animationDuration = (Math.random() * 15 + 10) + 's';
      p.style.animationDelay = (Math.random() * 10) + 's';
      pc.appendChild(p);
    }
    const pul = $('bg-pulses');
    if (pul) for (let i = 0; i < 5; i++) {
      const p = document.createElement('div');
      p.className = 'bg-pulse';
      const s = Math.random() * 200 + 80;
      p.style.width = s + 'px'; p.style.height = s + 'px';
      p.style.left = Math.random() * 80 + 10 + '%';
      p.style.top = Math.random() * 80 + 10 + '%';
      p.style.animationDelay = (Math.random() * 8) + 's';
      p.style.animationDuration = (Math.random() * 8 + 6) + 's';
      pul.appendChild(p);
    }
    const st = $('bg-stars');
    if (st) for (let i = 0; i < 40; i++) {
      const s = document.createElement('div');
      s.className = 'bg-star';
      s.style.left = Math.random() * 100 + '%';
      s.style.top = Math.random() * 100 + '%';
      s.style.animationDelay = (Math.random() * 3) + 's';
      s.style.animationDuration = (Math.random() * 2 + 2) + 's';
      st.appendChild(s);
    }
  }
  function initFooterParticles() {
    const c = $('footer-particles');
    if (!c) return;
    for (let i = 0; i < 15; i++) {
      const p = document.createElement('div');
      p.className = 'footer-particle';
      const s = Math.random() * 8 + 3;
      p.style.width = s + 'px'; p.style.height = s + 'px';
      p.style.left = Math.random() * 100 + '%';
      p.style.top = Math.random() * 100 + '%';
      p.style.animationDelay = (Math.random() * 6) + 's';
      p.style.animationDuration = (Math.random() * 4 + 4) + 's';
      c.appendChild(p);
    }
  }

  // ======================== СТАРТ ========================
  (async () => {
    initBackgroundParticles();
    initFooterParticles();
    await loadAll();
    render();
  })();
})();