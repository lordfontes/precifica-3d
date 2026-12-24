import {calculate, defaults, groups} from './pricing.mjs?v=3';
import {firebaseConfig} from './firebase-config.mjs?v=3';
import {createCatalog} from './catalog.mjs?v=3';

const get = id => document.getElementById(id);
const make = tag => document.createElement(tag);
const currency = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
const storageKey = 'precifica-3d.quote.v1';
const form = get('quote');
const fields = new Map();
let filamentInputs = [];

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
  entries.forEach(entry => addField(grid, entry));
  section.append(summary, grid);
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
    energy.onclick = () => applyParameters({energy:0.75882});
    actions.append(add, energy);
    const note = make('p');
    note.className = 'tariff-note';
    note.textContent = 'Indaiatuba · CPFL Piratininga B1 · R$ 0,75882/kWh (TE + TUSD desde 23/10/2026, sem tributos e bandeira).';
    const rows = make('div');
    rows.id = 'filament-rows';
    section.append(actions, note, rows);
  }
  get('groups').append(section);
});

function addFilament({name = '', grams = 0, rate = 0} = {}) {
  const row = make('div');
  row.className = 'fields filament-row';
  function input(caption, value, numeric) {
    const label = make('label');
    label.textContent = caption;
    const field = make('input');
    field.type = numeric ? 'number' : 'text';
    field.value = value ?? '';
    if (numeric) {
      field.min = '0';
      field.step = 'any';
      field.inputMode = 'decimal';
    } else field.maxLength = 120;
    label.append(field);
    row.append(label);
    return field;
  }
  const entry = {
    name:input('Identificação do filamento', name, false),
    grams:input('Consumo por peça (g)', grams, true),
    rate:input('Preço do quilo (R$)', rate, true)
  };
  const remove = make('button');
  remove.type = 'button';
  remove.textContent = 'Remover filamento';
  remove.onclick = () => {
    filamentInputs = filamentInputs.filter(item => item !== entry);
    row.remove();
    update();
  };
  row.append(remove);
  filamentInputs.push(entry);
  get('filament-rows').append(row);
}

function applyParameters(values) {
  for (const [key, value] of Object.entries(values)) fields.get(key).value = value;
  update();
}

function fill(data) {
  filamentInputs = [];
  get('filament-rows').replaceChildren();
  for (const filament of data.filaments ?? []) addFilament(filament);
  for (const [key, field] of fields) field.value = data[key] ?? '';
  update();
}

function parameters() {
  return {
    ...Object.fromEntries(Array.from(fields, ([key, field]) => [
      key, field.type === 'number' ? field.valueAsNumber : field.value.trim()
    ])),
    filaments: filamentInputs.map(({name, grams, rate}) => ({
      name:name.value.trim(), grams:grams.valueAsNumber, rate:rate.valueAsNumber
    }))
  };
}

function update() {
  const values = parameters();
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
form.addEventListener('input', update);
form.addEventListener('submit', event => event.preventDefault());
get('reset').onclick = () => {
  if (window.confirm('Substituir os valores deste dispositivo pelo exemplo?')) fill(defaults);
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
  catalogUi = createCatalog({
    button: get('catalog'),
    apply: applyParameters,
    addMaterial(name, rate) {
      addFilament({name,rate});
      update();
      get('filament-rows').closest('details').open = true;
      filamentInputs.at(-1).grams.focus();
    },
    openAccount() { get('cloud').click(); }
  });
  get('cloud').hidden = false;
  get('close-account').onclick = () => get('account').close();
  let connection;
  get('cloud').onclick = () => {
    get('account').showModal();
    connection ??= connectCloud().catch(error => {
      get('cloud-status').textContent = 'Não foi possível iniciar o Firebase. Verifique a configuração e a conexão.';
      console.error(error);
      connection = undefined;
    });
  };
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
      fill(data);
      return 'Orçamento carregado.';
    });
  };
  get('signout').onclick = () => action(async () => {
    await authSdk.signOut(auth);
    return 'Sessão encerrada.';
  });
}


