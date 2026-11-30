const axes = ['length', 'width', 'height'];
const axisNames = ['Длина', 'Ширина', 'Высота'];
const defaultShipping = () => ({
  length: 380, width: 280, height: 120, thickness: 4, turns: 1,
  rollWidth: 500, rollLength: 100, overlap: 90, reserve: 10,
  giftPrice: 0, cartonPrice: 0, rollPrice: 0
});
const defaultSchedule = () => ({
  enabled: false, hours: 8, pause: 30, efficiency: 90, deadline: 2,
  stages: [['Сборка коробки', 1], ['Укладка содержимого', 2], ['Открытка', 0.5],
    ['Оборачивание плёнкой', 1.5], ['Транспортировочная упаковка', 2], ['Маркировка', 1]]
    .map(([name, minutes]) => ({ name, minutes }))
});

function numericField(obj, key, title, options = {}) {
  return field(title, inputFor(obj, key, { min: 0, step: 0.01, ...options }));
}

function shippingEstimate(box, ship, quantity) {
  const gift = axes.map(key => round(box[key] * 10));
  const clearance = axes.map((key, i) => (ship[key] - gift[i]) / 2);
  const wrapped = gift.map(side => side + 2 * ship.thickness * ship.turns);
  const after = axes.map((key, i) => (ship[key] - wrapped[i]) / 2);
  // Cut across the roll, wrapping around the width and height.
  const cut = round(2 * (gift[1] + gift[2]) * ship.turns + ship.overlap);
  const perRoll = cut > 0 ? Math.floor(ship.rollLength * 1000 / cut) : 0;
  const pieces = Math.ceil(quantity * (100 + ship.reserve) / 100);
  const rolls = perRoll ? Math.ceil(pieces / perRoll) : 0;
  const meters = cut * pieces / 1000;
  const area = cut * ship.rollWidth / 1e6;
  const valid = gift.every(n => n > 0) && axes.every(k => ship[k] > 0) && ship.turns >= 1 && ship.rollWidth > 0 && perRoll > 0;
  const cost = round(quantity * (ship.giftPrice + ship.cartonPrice) + rolls * ship.rollPrice);
  return { gift, clearance, wrapped, after, cut, perRoll, pieces, rolls, meters, area, valid, cost };
}

function renderShipping() {
  const container = byId('shipping-fields');
  container.replaceChildren();
  const film = byId('film-fields');
  film.replaceChildren();
  const ship = state.shipping;
  byId('shipping-toggle').textContent = ship ? 'Исключить транспортную упаковку' : 'Рассчитать транспортную упаковку';
  byId('shipping-body').hidden = !ship;
  if (!ship) return;
  axes.forEach((key, i) => container.append(numericField(ship, key, axisNames[i] + ' внутри короба, мм')));
  for (const [key, label] of [
    ['thickness','Толщина плёнки за оборот, мм'], ['turns','Полных оборотов'],
    ['rollWidth','Ширина рулона, мм'], ['rollLength','Длина рулона, м'],
    ['overlap','Нахлёст на отрез, мм'], ['reserve','Запас отрезов, %'],
    ['giftPrice','Цена подарочной коробки, ₽'], ['cartonPrice','Цена транспортного короба, ₽'],
    ['rollPrice','Цена целого рулона, ₽']
  ]) film.append(numericField(ship, key, label, key === 'turns' ? { min: 1, step: 1 } : {}));
}

function shippingLines(s) {
  const ship = state.shipping;
  const fmt = value => number.format(value);
  const dims = values => values.map(fmt).join(' × ');
  if (!s.valid) return [['Расчёт', 'Проверьте размеры и длину рулона. Из одного рулона должен получаться хотя бы один полный отрез.']];
  const verdict = s.after.some(v => v < 0) ? 'Обёрнутый подарок не помещается' : 'Обёрнутый подарок помещается по габаритам';
  return [
    ['Зазор до обёртывания, с каждой стороны', dims(s.clearance) + ' мм'],
    ['После обёртывания', dims(s.wrapped) + ' мм'],
    ['Зазор после обёртывания, с каждой стороны', dims(s.after) + ' мм'],
    ['Посадка', verdict + '. Проверьте складки и нахлёст на образце.'],
    ['Отрез на подарок', dims([ship.rollWidth, s.cut]) + ' мм · ' + fmt(s.area) + ' м²'],
    ['Запас ширины за каждым торцом', fmt((ship.rollWidth - s.gift[0]) / 2) + ' мм'],
    ['Проверка ширины', ship.rollWidth < s.gift[0] + s.gift[2] ? 'Недостаточно для закрытия торцов встык при таком раскрое' : 'Ширины хватает для подгиба на половину высоты с каждого торца'],
    ['Целых отрезов из рулона', fmt(s.perRoll)],
    ['На партию с запасом', fmt(s.pieces) + ' отрезов · ' + fmt(s.meters) + ' м'],
    ['Закупить рулонов', fmt(s.rolls) + ' шт.'],
    ['Остаток после раскроя с запасом', fmt(s.rolls * ship.rollLength - s.meters) + ' м суммарно'],
    ['Подарочные / транспортные коробки', fmt(state.quantity) + ' / ' + fmt(state.quantity) + ' шт.'],
    ['Закупка коробок и рулонов', money(s.cost)]
  ];
}

function showRows(id, rows) {
  const list = byId(id);
  list.replaceChildren();
  for (const [title, value] of rows) {
    const group = document.createElement('div');
    const term = document.createElement('dt');
    const detail = document.createElement('dd');
    term.textContent = title;
    detail.textContent = value;
    group.append(term, detail);
    list.append(group);
  }
}

function renderSchedule() {
  const plan = state.schedule;
  byId('stage-mode').checked = plan.enabled;
  byId('stage-body').hidden = !plan.enabled;
  byId('shift-fields').replaceChildren(
    numericField(plan,'hours','Длительность смены, ч', { max: 24 }),
    numericField(plan,'pause','Перерывы за смену, мин'),
    numericField(plan,'efficiency','Эффективность, %', { max: 100 }),
    numericField(plan,'deadline','Срок заказа, раб. дн.', { step: 1 })
  );
  const list = byId('stages');
  list.replaceChildren();
  plan.stages.forEach((stage, index) => {
    const row = document.createElement('div');
    row.className = 'stage-row';
    row.append(field('Операция', inputFor(stage,'name')), numericField(stage,'minutes','Минут на подарок'),
      removeButton('Удалить операцию ' + (index + 1), () => {
        plan.stages.splice(index, 1);
        renderSchedule(); update(); save();
      }));
    list.append(row);
  });
}

function shiftEstimate(plan) {
  const minutes = plan.stages.reduce((sum, stage) => sum + stage.minutes, 0);
  const usable = Math.max(0, plan.hours * 60 - plan.pause) * plan.efficiency / 100;
  const capacity = minutes ? Math.floor(usable / minutes) : 0;
  const team = capacity * state.workers.length;
  const required = capacity && plan.deadline ? Math.ceil(state.quantity / (capacity * plan.deadline)) : null;
  return { minutes, capacity, team, required };
}

function reportRows() {
  const pairs = selector => Array.from(document.querySelectorAll(selector)).filter(row => !row.hidden).map(row =>
    [row.querySelector('dt').textContent, row.querySelector('dd').textContent]);
  const rows = [['Проект', state.project], ...pairs('.summary dl > div'), ['Всего', byId('total').textContent]];
  for (const component of state.items) rows.push([component.name, component.count + ' шт. × ' + money(component.price)]);
  if (state.shipping) rows.push(...pairs('#shipping-results > div'));
  if (state.schedule.enabled) {
    rows.push(...state.schedule.stages.map(s => [s.name, number.format(s.minutes) + ' мин']), ...pairs('#shift-results > div'));
  }
  for (const [index, material] of state.box.materials.entries()) {
    rows.push([materialTypes[material.type].name, byId('pack-lines').children[index].querySelector('.worker-result').textContent]);
  }
  for (const person of state.workers) rows.push([person.name || 'Упаковщик', money(payFor(person).total)]);
  return rows;
}

function bindWorkshop() {
  byId('shipping-toggle').onclick = () => {
    if (state.shipping) {
      state.savedShipping = state.shipping;
      state.shipping = null;
    } else state.shipping = state.savedShipping ?? defaultShipping();
    renderShipping(); update(); save();
  };
  byId('use-dimensions').onclick = () => {
    Object.assign(state.box, { length: 35.5, width: 25.5, height: 10 });
    Object.assign(state.shipping, { length: 380, width: 280, height: 120 });
    renderPackaging(); renderShipping(); update(); save();
  };
  byId('stage-mode').onchange = event => {
    state.schedule.enabled = event.target.checked;
    renderWorkers();
    renderSchedule(); update(); save();
  };
  byId('add-stage').onclick = () => {
    state.schedule.stages.push({ name: '', minutes: 0 });
    renderSchedule(); update(); save();
    byId('stages').lastElementChild.querySelector('input').focus();
  };
  byId('csv').onclick = () => {
    const cell = value => {
      let text = String(value);
      if (/^[\s]*[=+@-]/.test(text)) text = "'" + text;
      return '"' + text.replaceAll('"','""') + '"';
    };
    const csv = '\uFEFF' + reportRows().map(row => row.map(cell).join(';')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    link.download = (state.project || 'Проект') + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  };
  window.addEventListener('beforeprint', () => showRows('print-report', reportRows()));
  byId('print').onclick = () => window.print();
}
