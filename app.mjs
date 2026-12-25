import {calculate, defaults, groups} from './pricing.mjs?v=5';
import {firebaseConfig} from './firebase-config.mjs?v=5';
import {createCatalog} from './catalog.mjs?v=5';
import {createHistory} from './history.mjs?v=5';

const get = id => document.getElementById(id);
const make = tag => document.createElement(tag);
const currency = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
const storageKey = 'precifica-3d.quote.v1';
const form = get('quote');
const fields = new Map();
let filamentInputs = [];
let chosen = {};
const pickerFields = [
  [['energy','Tarifa de energia']],
  [['machines','Máquina']],
  [['labor','Mão de obra']],
  [['platforms','Plataforma de venda'],['packaging','Embalagem'],['shipping','Envio']]
];
const pickers = new Map();
const catalogOptions = new Map();
const catalogRequests = new Map();
let catalogUser = null;
let historyUi;
let primaryMaterial;
const materialColumns = ['Filamento','Tipo','Cor','Marca','Gramas por peça','R$/kg','Custo por peça','Ações'];

function itemSource(item) {
  return {id:item.id,label:item.label,...(item.material ? {material:item.material} : {})};
}

function materialCell(row, column, child) {
  const cell = make('td');
  cell.dataset.label = materialColumns[column];
  if (child) cell.append(child);
  row.append(cell);
  return cell;
}

function updateMaterialCells(entry, source) {
  entry.name.hidden = Boolean(source);
  const fromCatalog = catalogOptions.get('filaments')?.find(item => item.id === source?.id);
  const material = source?.material ?? fromCatalog?.material;
  for (const [key,cell] of Object.entries(entry.details)) cell.textContent = material?.[key] ?? '—';
  const grams = entry.grams.valueAsNumber;
  const rate = entry.rate.valueAsNumber;
  entry.cost.textContent = Number.isFinite(grams * rate) ? currency.format(grams * rate / 1000) : '—';
}

function refreshPicker(picker) {
  const {kind, select, current} = picker;
  const options = catalogOptions.get(kind);
  const selected = current();
  select.replaceChildren(new Option('Preenchimento manual', ''));
  for (const item of options ?? []) select.add(new Option(item.label, item.id));
  if (selected && !Array.from(select.options).some(option => option.value === selected.id)) {
    select.add(new Option(selected.label + ' (valores no orçamento)', selected.id));
  }
  if (options === undefined || options === null || !options.length) {
    const message = !catalogUser ? 'Entre para escolher um cadastro'
      : options === undefined ? 'Carregando cadastros…'
      : options === null ? 'Cadastros indisponíveis'
      : 'Nenhum item cadastrado';
    const unavailable = new Option(message,'unavailable');
    unavailable.disabled = true;
    select.add(unavailable);
  }
  select.value = selected?.id ?? (options?.length ? '' : 'unavailable');
}

function quotePicker(kind, caption, current, selectItem) {
  const label = make('label');
  label.className = 'quote-picker';
  label.textContent = caption;
  const select = make('select');
  const picker = {kind,select,current};
  select.onchange = () => {
    const item = catalogOptions.get(kind)?.find(option => option.id === select.value);
    if (item || !select.value) selectItem(item);
  };
  label.append(select);
  refreshPicker(picker);
  return picker;
}

function renderPickers(kind) {
  if (pickers.has(kind)) refreshPicker(pickers.get(kind));
  if (kind === 'filaments') {
    for (const entry of [primaryMaterial, ...filamentInputs]) {
      if (entry?.picker) refreshPicker(entry.picker);
    }
  }
}

async function loadOptions(kind) {
  const user = catalogUser;
  const request = Symbol();
  catalogRequests.set(kind, request);
  try {
    const options = user ? await catalogUi.options(kind) : [];
    if (catalogRequests.get(kind) === request) {
      catalogOptions.set(kind, options);
      if (kind === 'filaments') {
        updateMaterialCells(primaryMaterial,chosen.filaments);
        for (const entry of filamentInputs) updateMaterialCells(entry,entry.source);
      }
    }
  } catch (error) {
    if (catalogRequests.get(kind) === request) catalogOptions.set(kind, null);
    console.error(error);
  }
  if (catalogRequests.get(kind) === request) renderPickers(kind);
}

function useCatalogItem(kind, item) {
  if (item) {
    chosen[kind] = itemSource(item);
    applyParameters(item.values);
  } else {
    delete chosen[kind];
    update();
  }
  renderPickers(kind);
}

function addField(parent, [key, caption, unit, initial]) {
  const label = make('label');
  label.textContent = caption;
  const control = make('span');
  control.className = 'control';
  const input = make('input');
  input.id = key;
  input.type = typeof initial === 'number' ? 'number' : 'text';
  if (input.type === 'number') {
    input.min = key === 'quantity' ? '1' : '0';
    input.step = key === 'quantity' ? '1' : 'any';
    input.inputMode = key === 'quantity' ? 'numeric' : 'decimal';
  } else {
    input.maxLength = 120;
  }
  control.append(input);
  if (unit) {
    const suffix = make('span');
    suffix.className = 'unit';
    suffix.textContent = unit;
    control.append(suffix);
  }
  label.append(control);
  parent.append(label);
  fields.set(key, input);
}
addField(get('project'), ['name','Nome da peça','',defaults.name]);
addField(get('project'), ['quantity','Peças no lote','',defaults.quantity]);
groups.forEach(([title, entries], index) => {
  const section = make('details');
  section.className = 'card';
  section.open = index === 0;
  const summary = make('summary');
  summary.textContent = title;
  const grid = make('div');
  grid.className = 'fields';
  entries.filter(([key]) => key !== 'weight' && key !== 'spool').forEach(entry => addField(grid, entry));
  section.append(summary);
  if (firebaseConfig) {
    const selectors = make('div');
    selectors.className = 'fields quote-selectors';
    for (const [kind,label] of pickerFields[index]) {
      const picker = quotePicker(kind,label,() => chosen[kind],item => useCatalogItem(kind,item));
      pickers.set(kind,picker);
      selectors.append(picker.select.parentElement);
    }
    section.append(selectors);
  }
  section.append(grid);
  if (index === 0) {
    const actions = make('div');
    actions.className = 'actions material-actions';
    const add = make('button');
    add.type = 'button';
    add.textContent = 'Adicionar filamento';
    add.onclick = () => { addFilament(); update(); };
    const energy = make('button');
    energy.type = 'button';
    energy.textContent = 'Usar tarifa de Indaiatuba';
    energy.onclick = () => {
      delete chosen.energy;
      applyParameters({energy:0.75882});
      renderPickers('energy');
    };
    actions.append(add, energy);
    const note = make('p');
    note.className = 'tariff-note';
    note.textContent = 'Indaiatuba · CPFL Piratininga B1 · R$ 0,75882/kWh (TE + TUSD desde 23/10/2026, sem tributos e bandeira).';
    const table = make('table');
    table.className = 'materials';
    table.setAttribute('aria-label','Filamentos por peça');
    const top = table.createTHead().insertRow();
    for (const caption of materialColumns) {
      const header = make('th');
      header.scope = 'col';
      header.textContent = caption;
      top.append(header);
    }
    const mainRows = table.createTBody();
    mainRows.className = 'primary-rows';
    const rows = table.createTBody();
    rows.id = 'filament-rows';
    const tableBox = make('div');
    tableBox.className = 'material-table';
    tableBox.append(table);
    section.append(tableBox, actions, note);
    primaryMaterial = addFilament({},mainRows,true);
    fields.set('weight',primaryMaterial.grams);
    fields.set('spool',primaryMaterial.rate);
    if (primaryMaterial.picker) pickers.set('filaments',primaryMaterial.picker);
  }
  get('groups').append(section);
});

function addFilament({name = '', grams = 0, rate = 0, source} = {},
  body = get('filament-rows'), primary = false) {
  const row = make('tr');
  row.className = 'filament-row';
  function input(caption, value, numeric) {
    const field = make('input');
    field.setAttribute('aria-label',caption);
    field.type = numeric ? 'number' : 'text';
    field.value = value ?? '';
    if (numeric) {
      field.min = '0';
      field.step = 'any';
      field.inputMode = 'decimal';
    } else field.maxLength = 120;
    return field;
  }
  const entry = {
    name:input('Identificação do filamento', name, false),
    grams:input('Consumo por peça (g)', grams, true),
    rate:input('Preço do quilo (R$)', rate, true),
    source
  };
  const nameCell = materialCell(row,0);
  if (firebaseConfig) {
    const picked = () => primary ? chosen.filaments : entry.source;
    entry.picker = quotePicker('filaments',primary ? 'Filamento principal' : 'Filamento cadastrado',picked,item => {
      if (primary) {
        useCatalogItem('filaments',item);
        return;
      }
      entry.source = item ? itemSource(item) : undefined;
      if (item) {
        entry.name.value = item.label;
        entry.rate.value = item.values.spool;
      }
      update();
      refreshPicker(entry.picker);
    });
    const label = entry.picker.select.parentElement;
    label.firstChild.remove();
    entry.picker.select.setAttribute('aria-label',primary ? 'Filamento principal' : 'Filamento cadastrado');
    nameCell.append(label);
  }
  if (!primary) {
    entry.name.placeholder = 'Nome manual';
    nameCell.append(entry.name);
  } else if (!firebaseConfig) {
    nameCell.textContent = 'Principal';
  }
  entry.details = Object.fromEntries(['type','color','brand'].map((key,index) => [key,materialCell(row,index+1)]));
  materialCell(row,4,entry.grams);
  materialCell(row,5,entry.rate);
  entry.cost = materialCell(row,6);
  const action = materialCell(row,7);
  const remove = make('button');
  remove.type = 'button';
  remove.textContent = 'Remover';
  remove.setAttribute('aria-label','Remover filamento');
  remove.onclick = () => {
    filamentInputs = filamentInputs.filter(item => item !== entry);
    row.remove();
    update();
  };
  if (!primary) {
    action.append(remove);
    filamentInputs.push(entry);
  }
  body.append(row);
  return entry;
}

function applyParameters(values) {
  for (const [key, value] of Object.entries(values)) fields.get(key).value = value;
  update();
}

function fill(data) {
  chosen = {...data.catalogSelections};
  filamentInputs = [];
  get('filament-rows').replaceChildren();
  for (const filament of data.filaments ?? []) addFilament(filament);
  for (const [key, field] of fields) field.value = data[key] ?? '';
  for (const kind of pickers.keys()) renderPickers(kind);
  update();
}

function parameters() {
  return {
    ...Object.fromEntries(Array.from(fields, ([key, field]) => [
      key, field.type === 'number' ? field.valueAsNumber : field.value.trim()
    ])),
    catalogSelections: chosen,
    filaments: filamentInputs.map(({name, grams, rate, source}) => ({
      name:name.value.trim(), grams:grams.valueAsNumber, rate:rate.valueAsNumber,
      ...(source ? {source} : {})
    }))
  };
}

function update() {
  const values = parameters();
  updateMaterialCells(primaryMaterial,chosen.filaments);
  for (const entry of filamentInputs) updateMaterialCells(entry,entry.source);
  historyUi?.draftChanged(values);
  try {
    localStorage.setItem(storageKey, JSON.stringify(values));
  } catch {
    get('local-status').textContent = 'Armazenamento local indisponível.';
  }
  get('breakdown').replaceChildren();
  try {
    const result = calculate(values);
    for (const key of ['price','total','cost','minimum','profit']) get(key).textContent = currency.format(result[key]);
    get('error').hidden = true;
    for (const [label, amount] of result.rows) {
      const row = make('div');
      const term = make('dt');
      const value = make('dd');
      term.textContent = label;
      value.textContent = currency.format(amount);
      row.append(term, value);
      get('breakdown').append(row);
    }
  } catch (error) {
    for (const key of ['price','total','cost','minimum','profit']) get(key).textContent = '—';
    get('error').textContent = error.message;
    get('error').hidden = false;
  }
}

let saved;
try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch {}
fill({...defaults, ...saved});
form.addEventListener('input', event => {
  if (event.target.tagName !== 'SELECT') update();
});
form.addEventListener('submit', event => event.preventDefault());
get('reset').onclick = () => {
  if (!window.confirm('Substituir os valores deste dispositivo pelo exemplo?')) return;
  if (historyUi) historyUi.openLegacy(defaults);
  else fill(defaults);
};

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  get('install').hidden = false;
  get('install').onclick = async () => {
    get('install').hidden = true;
    await event.prompt();
  };
});

let catalogUi;
if (firebaseConfig) {
  get('catalog').hidden = false;
  historyUi = createHistory({
    get, read:parameters, load:fill, validate:calculate,
    newData:() => ({...defaults,name:''}), openAccount:() => get('cloud').click()
  });
  get('project-actions').hidden = false;
  catalogUi = createCatalog({
    button: get('catalog'),
    apply: useCatalogItem,
    onChange: loadOptions,
    addMaterial(item) {
      addFilament({name:item.label,rate:item.values.spool,source:itemSource(item)});
      update();
      get('filament-rows').closest('details').open = true;
      filamentInputs.at(-1).grams.focus();
    },
    openAccount() { get('cloud').click(); }
  });
  get('cloud').hidden = false;
  get('close-account').onclick = () => get('account').close();
  let connection;
  const ensureConnection = () => {
    connection ??= connectCloud().catch(error => {
      get('cloud-status').textContent = 'Não foi possível iniciar o Firebase. Verifique a configuração e a conexão.';
      console.error(error);
      connection = undefined;
    });
  };
  get('cloud').onclick = () => {
    get('account').showModal();
    ensureConnection();
  };
  ensureConnection();
}

async function connectCloud() {
  const base = 'https://www.gstatic.com/firebasejs/13.5.1';
  const [sdk, authSdk, store] = await Promise.all([
    import(base + '/firebase-app.js'), import(base + '/firebase-auth.js'), import(base + '/firebase-firestore.js')
  ]);
  const app = sdk.initializeApp(firebaseConfig);
  const auth = authSdk.getAuth(app);
  const db = store.getFirestore(app);
  const status = get('cloud-status');
  const signin = get('signin');
  const signed = get('signed');
  const document = uid => store.doc(db, 'users', uid, 'quotes', 'current');
  authSdk.onAuthStateChanged(auth, user => {
    signin.hidden = Boolean(user);
    get('google-signin').hidden = Boolean(user);
    catalogUi.setSession(user, store, db);
    historyUi.setSession(user,store,db);
    catalogUser = user;
    catalogOptions.clear();
    for (const kind of pickers.keys()) {
      renderPickers(kind);
      void loadOptions(kind);
    }
    signed.hidden = !user;
    get('identity').textContent = user?.email ?? '';
    if (user) get('password').value = '';
  });
  async function action(work) {
    const buttons = get('account').querySelectorAll('button:not(#close-account)');
    buttons.forEach(button => {button.disabled = true;});
    status.textContent = 'Aguarde…';
    try {
      status.textContent = await work();
    } catch (error) {
      status.textContent = error.code === 'auth/email-already-in-use'
        ? 'Já existe uma conta com esse e-mail.'
        : error.code === 'auth/invalid-credential'
          ? 'E-mail ou senha inválidos.'
          : error.code ? 'A operação falhou. Verifique a conexão e a configuração do Firebase.' : error.message;
    } finally {
      buttons.forEach(button => {button.disabled = false;});
    }
  }
  get('google-signin').onclick = () => action(async () => {
    await authSdk.signInWithPopup(auth, new authSdk.GoogleAuthProvider());
    return 'Conta Google conectada.';
  });
  signin.onsubmit = event => {
    event.preventDefault();
    const register = event.submitter?.value === 'register';
    void action(async () => {
      const request = register ? authSdk.createUserWithEmailAndPassword : authSdk.signInWithEmailAndPassword;
      await request(auth, get('email').value.trim(), get('password').value);
      return 'Conta conectada.';
    });
  };
  get('upload').onclick = () => action(async () => {
    const data = parameters();
    calculate(data);
    await store.setDoc(document(auth.currentUser.uid), {data, updatedAt: store.serverTimestamp()});
    return 'Orçamento salvo na nuvem.';
  });
  get('download').onclick = () => {
    if (!window.confirm('Substituir os valores deste dispositivo pelo orçamento salvo na nuvem?')) return;
    void action(async () => {
      const snapshot = await store.getDocFromServer(document(auth.currentUser.uid));
      if (!snapshot.exists()) return 'Esta conta ainda não tem um orçamento salvo.';
      const data = {...defaults, ...snapshot.data().data};
      calculate(data);
      historyUi.openLegacy(data);
      return 'Orçamento carregado.';
    });
  };
  get('signout').onclick = () => action(async () => {
    await authSdk.signOut(auth);
    return 'Sessão encerrada.';
  });
}



