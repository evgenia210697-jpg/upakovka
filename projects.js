// Each project has its own storage entry so saving one leaves the others intact.
const projectPrefix = 'upakovka.saved.';
const activeKey = 'upakovka.active';
const projects = new Map();
const newBox = () => ({ length: 30, width: 20, height: 10, materials: [] });

function validatedProject(data) {
  const numeric = (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1e9;
  const named = (x) => x && typeof x.name === 'string';
  if (!data || typeof data.project !== 'string' || !numeric(data.quantity)
    || !Array.isArray(data.items) || !Array.isArray(data.workers)
    || !data.items.every(x => named(x) && numeric(x.count) && numeric(x.price))
    || !data.workers.every(x => named(x) && ['pace','plan','actual','defects','rate','over','quality','threshold'].every(k => numeric(x[k])))) {
    throw new Error('Некорректные данные проекта');
  }
  const box = data.box ?? newBox();
  if (!['length','width','height'].every(k => numeric(box[k])) || !Array.isArray(box.materials)
    || !box.materials.every(x => x && Object.hasOwn(materialTypes, x.type) && ['factor','reserve','price'].every(k => numeric(x[k])))) {
    throw new Error('Некорректные данные упаковки');
  }
  const schedule = data.schedule ?? defaultSchedule();
  if (typeof schedule.enabled !== 'boolean' || !['hours','pause','efficiency','deadline'].every(k => numeric(schedule[k]))
    || !Array.isArray(schedule.stages) || !schedule.stages.every(s => named(s) && numeric(s.minutes))) throw new Error('Некорректные операции');
  for (const config of [data.shipping, data.savedShipping]) {
    if (config != null && !Object.keys(defaultShipping()).every(k => numeric(config[k]))) throw new Error('Некорректный раскрой');
  }
  for (const person of data.workers) {
    if (!['piece','hour','shift'].includes(person.mode ?? 'piece') ||
      !['hourRate','shiftRate','hours','shifts'].every(k => numeric(person[k] ?? 0))) throw new Error('Некорректная оплата');
  }
  return { project: data.project, quantity: data.quantity, items: data.items, workers: data.workers, box,
    schedule, shipping: data.shipping ?? null, savedShipping: data.savedShipping ?? null };
}

function newProject(name) {
  return validatedProject({ project: name, quantity: 1, items: [], workers: [] });
}

function loadProjects() {
  let selected;
  try {
    selected = localStorage.getItem(activeKey);
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(projectPrefix)) continue;
      try {
        projects.set(key.slice(projectPrefix.length), validatedProject(JSON.parse(localStorage.getItem(key))));
      } catch { /* Preserve unreadable entries in storage. */ }
    }
    if (!projects.size) {
      const old = localStorage.getItem('upakovka.project.v1');
      if (old) projects.set(crypto.randomUUID(), validatedProject(JSON.parse(old)));
    }
  } catch { /* In private mode the current session can still export a copy. */ }
  if (!projects.size) projects.set(crypto.randomUUID(), newProject('Мой заказ'));
  return projects.has(selected) ? selected : projects.keys().next().value;
}

function projectOptions() {
  const select = byId('projects');
  select.replaceChildren();
  for (const [id, project] of projects) select.add(new Option(project.project.trim() || 'Без названия', id));
  select.value = currentId;
}

function openProject(id) {
  currentId = id;
  state = projects.get(id);
  projectOptions();
  renderProject();
  setTab('gift');
  save();
}

function bindProjects() {
  byId('projects').onchange = event => openProject(event.target.value);
  byId('new-project').onclick = () => {
    const name = prompt('Название нового проекта', 'Новый проект');
    if (!name?.trim()) return;
    const id = crypto.randomUUID();
    projects.set(id, newProject(name.trim()));
    openProject(id);
  };
  byId('export').onclick = () => {
    const blob = new Blob([JSON.stringify({ format: 'gift-project-v1', project: state }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = (state.project.trim() || 'Проект') + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  byId('import').onclick = () => byId('file').click();
  byId('file').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const record = JSON.parse(await file.text());
      if (record.format !== 'gift-project-v1') throw new Error();
      const data = validatedProject(record.project);
      const id = crypto.randomUUID();
      projects.set(id, data);
      openProject(id);
    } catch {
      alert('Не удалось открыть проект. Выберите JSON-файл, скачанный из конструктора.');
    } finally {
      byId('file').value = '';
    }
  };
}

window.addEventListener('storage', event => {
  if (!event.key?.startsWith(projectPrefix) || !event.newValue) return;
  const id = event.key.slice(projectPrefix.length);
  try {
    const project = validatedProject(JSON.parse(event.newValue));
    projects.set(id, project);
    projectOptions();
    if (id === currentId) {
      state = project;
      renderProject();
    }
  } catch { /* Keep the currently open copy if another tab wrote invalid data. */ }
});
