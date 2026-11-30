const byId = (id) => document.getElementById(id);
const icon = (name) => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;
const currency = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', minimumFractionDigits: 0 });
const number = new Intl.NumberFormat('ru-RU');
const money = (value) => currency.format(value);
const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const item = (name = '', count = 1, price = 0) => ({ name, count, price });
const worker = (name = '') => ({ name, pace: 0, plan: 0, actual: 0, defects: 0, rate: 0, over: 0, quality: 0, threshold: 98 });
const demo = {
  project: 'Уютный вечер',
  quantity: 120,
  items: [item('Подарочная коробка', 1, 180), item('Ароматическая свеча', 1, 390), item('Бумажный наполнитель', 1, 45), item('Лента', 1, 35)],
  workers: [
    { ...worker('Анна'), pace: 24, plan: 60, actual: 65, defects: 1, rate: 80, over: 25, quality: 10 },
    { ...worker('Мария'), pace: 18, plan: 50, actual: 55, defects: 0, rate: 80, over: 25, quality: 10 },
  ],
};

let currentId = loadProjects(demo);
let state = projects.get(currentId);
const tabs = ['gift', 'pack', 'plan', 'team'];
let active = 'gift';

function save() {
  try {
    localStorage.setItem(projectPrefix + currentId, JSON.stringify(state));
    localStorage.setItem(activeKey, currentId);
    byId('save').innerHTML = `${icon('check')} Сохранено на устройстве`;
  } catch {
    byId('save').textContent = 'Сохраните копию в файл';
  }
}

function setTab(tab) {
  active = tab;
  document.querySelectorAll('[data-tab]').forEach((button) => {
    const current = button.dataset.tab === active;
    button.classList.toggle('active', current);
    if (current) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
  for (const name of tabs) byId(`${name}-panel`).hidden = name !== active;
  const next = byId('next');
  next.innerHTML = active === 'gift' ? `К упаковке ${icon('arrow')}`
    : active === 'pack' ? `К плану сборки ${icon('arrow')}`
    : active === 'plan' ? `К расчёту зарплаты ${icon('arrow')}` : `К составу подарка ${icon('arrow')}`;
}

function inputFor(record, property, { min, max, step = 1, label, placeholder, limit = 100 } = {}, onChange = update) {
  const input = document.createElement('input');
  const numeric = min !== undefined;
  if (numeric) {
    input.type = 'number';
    input.inputMode = step === 1 ? 'numeric' : 'decimal';
    input.min = min;
    input.max = max ?? (step === 1 ? 1_000_000 : 1_000_000_000);
    input.step = step;
  } else {
    input.maxLength = limit;
  }
  input.value = record[property];
  if (label) input.setAttribute('aria-label', label);
  if (placeholder) input.placeholder = placeholder;
  input.addEventListener('input', () => {
    if (numeric) {
      const parsed = Number(input.value);
      const bounded = Math.min(Number(input.max), Math.max(min, parsed));
      record[property] = step === 1 ? Math.floor(bounded) : round(bounded);
    } else {
      record[property] = input.value;
    }
    onChange();
    save();
  });
  if (numeric) input.addEventListener('blur', () => { input.value = record[property]; });
  return input;
}

function field(title, input) {
  const label = document.createElement('label');
  label.className = 'field';
  label.append(title, input);
  return label;
}

function removeButton(label, action) {
  const button = document.createElement('button');
  button.className = 'remove';
  button.type = 'button';
  button.innerHTML = icon('trash');
  button.setAttribute('aria-label', label);
  button.addEventListener('click', action);
  return button;
}

function renderItems() {
  const list = byId('items');
  list.replaceChildren();
  if (!state.items.length) list.innerHTML = '<p class="empty">Добавьте первый компонент подарка.</p>';
  state.items.forEach((component, index) => {
    const row = document.createElement('div');
    row.className = 'item-grid item-row';
    const result = document.createElement('output');
    result.dataset.itemTotal = index;
    row.append(
      inputFor(component, 'name', { label: `Компонент ${index + 1}`, placeholder: 'Название' }),
      inputFor(component, 'count', { min: 0, label: `Количество компонента ${index + 1}` }),
      inputFor(component, 'price', { min: 0, step: 0.01, label: `Цена компонента ${index + 1}` }),
      result,
      removeButton(`Удалить компонент ${index + 1}`, () => {
        state.items.splice(index, 1);
        renderItems();
        update();
        save();
      }),
    );
    const labels = ['Компонент', 'Количество', 'Цена за шт., ₽'];
    row.querySelectorAll('input').forEach((input, i) => {
      const label = document.createElement('label');
      label.className = 'component-field';
      const caption = document.createElement('span');
      caption.textContent = labels[i];
      input.replaceWith(label);
      label.append(caption, input);
    });
    list.append(row);
  });
}

function renderPlanWorkers() {
  const list = byId('plan-workers');
  list.replaceChildren();
  if (!state.workers.length) {
    list.innerHTML = '<p class="empty">Добавьте упаковщика в разделе «Зарплата и бонусы», чтобы рассчитать срок.</p>';
  }
  state.workers.forEach((person, index) => {
    const label = field(`${person.name.trim() || `Упаковщик ${index + 1}`} · подарков за рабочий день`,
      inputFor(person, 'pace', { min: 0 }));
    label.classList.add('plan-row');
    list.append(label);
  });
}

function renderWorkers() {
  const list = byId('workers');
  list.replaceChildren();
  if (!state.workers.length) list.innerHTML = '<p class="empty">Добавьте упаковщика, чтобы рассчитать оплату.</p>';
  state.workers.forEach((person, index) => {
    const row = document.createElement('section');
    row.className = 'worker';
    row.innerHTML = `<div class="worker-head"><h3>Упаковщик ${index + 1}</h3></div><div class="worker-fields"></div><div class="worker-result" data-worker-total="${index}"></div>`;
    row.querySelector('.worker-head').append(removeButton(`Удалить упаковщика ${index + 1}`, () => {
      state.workers.splice(index, 1);
      renderWorkers();
      renderPlanWorkers();
      update();
      save();
    }));
    const mode = document.createElement('select');
    for (const [id, title] of [['piece','Сдельная'], ['hour','Почасовая'], ['shift','Посменная']]) mode.add(new Option(title, id));
    mode.value = person.mode ?? 'piece';
    mode.onchange = () => { person.mode = mode.value; renderWorkers(); update(); save(); };
    const payFields = [field('Вид оплаты', mode)];
    if (mode.value === 'piece') payFields.push(numericField(person, 'rate', 'Ставка за принятый подарок, ₽'));
    else {
      const hourly = mode.value === 'hour';
      const timeKey = hourly ? 'hours' : 'shifts';
      const rateKey = hourly ? 'hourRate' : 'shiftRate';
      person[timeKey] ??= 0;
      person[rateKey] ??= 0;
      payFields.push(numericField(person, rateKey, hourly ? 'Ставка за час, ₽' : 'Ставка за смену, ₽'),
        numericField(person, timeKey, hourly ? 'Отработано часов' : 'Отработано смен'));
    }
    row.querySelector('.worker-fields').append(
      field('Имя', inputFor(person, 'name', { placeholder: 'Имя упаковщика' }, renderPlanWorkers)),
      ...payFields,
      field('План на партию, шт.', inputFor(person, 'plan', { min: 0 })),
      field('Собрано всего, шт.', inputFor(person, 'actual', { min: 0 })),
      field('Не прошло приёмку, шт.', inputFor(person, 'defects', { min: 0 })),
      field('Бонус за подарок сверх плана, ₽', inputFor(person, 'over', { min: 0, step: 0.01 })),
      field('Надбавка за качество, % от базы', inputFor(person, 'quality', { min: 0, max: 1000, step: 0.01 })),
      field('Минимальная доля приёмки, %', inputFor(person, 'threshold', { min: 0, max: 100, step: 0.01 })),
    );
    list.append(row);
  });
}

function payFor(person) {
  const accepted = Math.max(0, person.actual - person.defects);
  const qualityPercent = person.actual ? accepted / person.actual * 100 : 0;
  const excess = person.plan > 0 ? Math.max(0, accepted - person.plan) : 0;
  const base = person.mode === 'hour' ? round(person.hours * person.hourRate)
    : person.mode === 'shift' ? round(person.shifts * person.shiftRate) : round(accepted * person.rate);
  const over = round(excess * person.over);
  const quality = person.actual > 0 && qualityPercent >= person.threshold ? round(base * person.quality / 100) : 0;
  return { accepted, qualityPercent, excess, base, over, quality, total: round(base + over + quality) };
}

function update() {
  let unit = packagingTotal();
  state.items.forEach((component, index) => {
    const subtotal = round(component.count * component.price);
    unit += subtotal;
    document.querySelector(`[data-item-total="${index}"]`).textContent = money(subtotal);
  });
  let payroll = 0;
  let accepted = 0;
  state.workers.forEach((person, index) => {
    const pay = payFor(person);
    payroll += pay.total;
    accepted += pay.accepted;
    const result = document.querySelector(`[data-worker-total="${index}"]`);
    result.innerHTML = `Принято: ${number.format(pay.accepted)} из ${number.format(person.actual)} · качество: ${person.actual ? number.format(pay.qualityPercent) + '%' : '—'} · сверх плана: ${person.plan ? number.format(pay.excess) : 'план не задан'}<br>База: ${money(pay.base)} · за план: ${money(pay.over)} · за качество: ${money(pay.quality)}<br><strong>К выплате: ${money(pay.total)}</strong>`;
    if (person.defects > person.actual) result.append(document.createElement('br'), 'Проверьте ввод: непринятых больше, чем собрано.');
  });

  const shift = shiftEstimate(state.schedule);
  showRows('shift-results', [
    ['Время операций на подарок', number.format(shift.minutes) + ' мин'],
    ['Один упаковщик за смену', shift.capacity + ' шт.'],
    ['Команда за смену (' + state.workers.length + ' чел.)', shift.team + ' шт.'],
    ['Нужно упаковщиков к сроку', shift.required === null ? 'Укажите время операций, рабочее время и срок' : shift.required + ' чел.']
  ]);
  const pace = state.schedule.enabled ? shift.team : state.workers.reduce((sum, person) => sum + person.pace, 0);
  const days = state.quantity ? (pace ? Math.ceil(state.quantity / pace) : null) : 0;
  const remaining = Math.max(0, state.quantity - accepted);
  const progress = byId('batch-progress');
  progress.max = state.quantity || 1;
  progress.value = Math.min(accepted, state.quantity);
  byId('progress-count').textContent = `${number.format(accepted)} из ${number.format(state.quantity)} шт.`;
  byId('progress-note').textContent = state.quantity === 0 ? 'Укажите размер партии.'
    : remaining === 0 ? 'Партия собрана.'
      : `Осталось ${number.format(remaining)} шт.${pace ? ` · ${number.format(Math.ceil(remaining / pace))} раб. дн. при текущем темпе` : ''}`;
  const ship = state.shipping && shippingEstimate(state.box, state.shipping, state.quantity);
  const shippingCost = ship?.valid ? ship.cost : 0;
  byId('shipping-budget').hidden = !ship;
  byId('shipping-cost').textContent = ship && !ship.valid ? 'Требуется расчёт' : money(shippingCost);
  showRows('shipping-results', ship ? shippingLines(ship) : []);
  const materials = round(round(unit) * state.quantity + shippingCost);
  byId('labor-unit').textContent = accepted ? money(payroll / accepted) : 'Пока нет принятых подарков';
  byId('summary-project').textContent = state.project.trim() || 'Набор без названия';
  byId('unit').textContent = state.quantity ? money(materials / state.quantity) : money(round(unit));
  byId('batch').textContent = `${number.format(state.quantity)} шт.`;
  byId('materials').textContent = money(materials);
  byId('days').textContent = days === null ? 'Укажите темп' : `${number.format(days)} раб. дн.`;
  byId('pay').textContent = money(round(payroll));
  byId('total').textContent = money(round(materials + payroll));
  if (ship && !ship.valid) {
    for (const id of ['unit','materials','total']) byId(id).textContent = 'Проверьте раскрой';
  }
  byId('plan-note').textContent = pace
    ? `Общий темп — ${number.format(pace)} шт. в день. Делим размер партии на общий темп и округляем вверх. Расчёт предполагает, что команда работает одновременно.`
    : state.schedule.enabled ? 'Проверьте длительность операций и смены, затем добавьте упаковщиков в разделе зарплаты.' : 'Укажите дневной темп хотя бы одного упаковщика. Нулевой темп исключает участника из расчёта срока.';
}

function renderProject() {
  const name = inputFor(state, 'project', { placeholder: 'Название проекта' }, () => {
    byId('projects').selectedOptions[0].textContent = state.project.trim() || 'Без названия';
    update();
  });
  name.id = 'project';
  byId('project').replaceWith(name);
  const batch = inputFor(state, 'quantity', { min: 0 });
  batch.id = 'quantity';
  byId('quantity').replaceWith(batch);
  renderItems();
  renderWorkers();
  renderPlanWorkers();
  renderPackaging();
  renderShipping();
  renderSchedule();
  update();
}
document.querySelectorAll('[data-tab]').forEach((button) =>
  button.addEventListener('click', () => setTab(button.dataset.tab)));
byId('next').addEventListener('click', () => {
  const next = tabs[(tabs.indexOf(active) + 1) % tabs.length];
  setTab(next);
  document.querySelector(`[data-tab="${next}"]`).focus();
});
byId('add-item').addEventListener('click', () => {
  state.items.push(item());
  renderItems();
  update();
  save();
  byId('items').lastElementChild.querySelector('input').focus();
});
byId('add-worker').addEventListener('click', () => {
  state.workers.push(worker());
  renderWorkers();
  renderPlanWorkers();
  update();
  save();
  byId('workers').lastElementChild.querySelector('input').focus();
});
bindProjects();
bindPackaging();
bindWorkshop();
openProject(currentId);
