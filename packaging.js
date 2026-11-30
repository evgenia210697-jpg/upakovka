const materialTypes = {
  bubble: { name: 'Пузырчатая плёнка', unit: 'м²', mode: 'area' },
  paper: { name: 'Упаковочная бумага', unit: 'м²', mode: 'area' },
  stretch: { name: 'Стрейч-плёнка', unit: 'м²', mode: 'area' },
  tape: { name: 'Скотч', unit: 'м', mode: 'loop' },
  filler: { name: 'Объёмный наполнитель', unit: 'л', mode: 'volume' },
};

function materialUsage(box, line) {
  const { length, width, height } = box;
  if (Math.min(length, width, height) <= 0) return 0;
  const mode = materialTypes[line.type].mode;
  let base;
  if (mode === 'area') base = 2 * (length * width + length * height + width * height) / 10000;
  if (mode === 'loop') base = 2 * (length + height) / 100;
  if (mode === 'volume') base = length * width * height / 1000 / 100;
  return base * line.factor * (1 + line.reserve / 100);
}

function renderPackaging() {
  const box = state.box;
  const dims = byId('dimensions');
  dims.replaceChildren();
  for (const [key, title] of [['length','Длина'], ['width','Ширина'], ['height','Высота']]) {
    dims.append(field(title + ', см', inputFor(box, key, { min: 0, step: 0.01 })));
  }
  const list = byId('pack-lines');
  list.replaceChildren();
  box.materials.forEach((line, index) => {
    const type = materialTypes[line.type];
    const card = document.createElement('section');
    card.className = 'worker';
    card.innerHTML = '<div class="worker-head"><h3></h3></div><div class="worker-fields"></div><p class="worker-result"></p>';
    card.querySelector('h3').textContent = type.name;
    card.querySelector('.worker-head').append(removeButton('Удалить материал ' + type.name, () => {
      box.materials.splice(index, 1);
      renderPackaging();
      update();
      save();
    }));
    const labels = { area: 'Слоёв по всей поверхности', loop: 'Оборотов по длине и высоте', volume: 'Доля объёма коробки, %' };
    card.querySelector('.worker-fields').append(
      field(labels[type.mode], inputFor(line, 'factor', { min: 0, max: type.mode === 'volume' ? 100 : 1000, step: 0.01 })),
      field('Запас, %', inputFor(line, 'reserve', { min: 0, step: 0.01 })),
      field('Цена за ' + type.unit + ', ₽', inputFor(line, 'price', { min: 0, step: 0.01 }))
    );
    list.append(card);
  });
}

function packagingTotal() {
  let total = 0;
  const results = byId('pack-lines').querySelectorAll('.worker-result');
  state.box.materials.forEach((line, index) => {
    if (state.shipping && line.type === 'bubble') {
      results[index].textContent = 'Плёнка учтена в расчёте целых рулонов.';
      return;
    }
    const usage = materialUsage(state.box, line);
    const unit = materialTypes[line.type].unit;
    const cost = round(usage * line.price);
    total += cost;
    results[index].textContent = `На коробку — ${number.format(usage)} ${unit}, ${money(cost)}. На партию — ${number.format(usage * state.quantity)} ${unit}, ${money(cost * state.quantity)}.`;
  });
  byId('pack-cost').textContent = money(total);
  return total;
}

function bindPackaging() {
  const select = byId('material');
  for (const [key, type] of Object.entries(materialTypes)) select.add(new Option(type.name, key));
  byId('add-material').onclick = () => {
    state.box.materials.push({ type: select.value, factor: select.value === 'filler' ? 30 : 1, reserve: 10, price: 0 });
    renderPackaging();
    update();
    save();
  };
}
