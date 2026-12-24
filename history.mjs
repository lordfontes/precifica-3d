const make = (tag, text) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
};

export function createHistory({get,read,load,validate,openAccount,newData}) {
  const dialog = get('history');
  const list = get('history-list');
  const search = get('history-search');
  const save = get('save-project');
  const bindingKey = 'precifica-3d.project-binding.v1';
  let user, store, db, active;
  let baseline = JSON.stringify(read());
  let projects = [];
  let shown = 25;
  let generation = 0;
  let saving = false;
  let pendingHistory = false;
  const date = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'});

  function message(id,text) {
    get(id).textContent = text;
    get(id).hidden = !text;
  }

  function saveBinding() {
    try {
      if (active && user) {
        localStorage.setItem(bindingKey,JSON.stringify({
          uid:user.uid, id:active.id, revision:active.revision, baseline
        }));
      } else localStorage.removeItem(bindingKey);
    } catch {}
  }

  function draftChanged(values) {
    const dirty = JSON.stringify(values) !== baseline;
    get('project-state').textContent = active
      ? (dirty ? 'Alterações sem salvar' : 'Salvo no histórico')
      : 'Rascunho local';
  }

  function replace(data,project) {
    active = project;
    load(data);
    baseline = JSON.stringify(read());
    saveBinding();
    draftChanged(read());
  }

  function canReplace() {
    return JSON.stringify(read()) === baseline
      || window.confirm('Há alterações sem salvar. Abrir outro orçamento e descartar essas alterações?');
  }

  function collection(account) {
    return store.collection(db,'users',account.uid,'projects');
  }

  function render() {
    const term = search.value.trim().toLocaleLowerCase('pt-BR');
    const matches = projects.filter(row => row.name.toLocaleLowerCase('pt-BR').includes(term));
    list.replaceChildren();
    for (const record of matches.slice(0,shown)) {
      const row = make('article');
      row.className = 'project-row';
      const info = make('div');
      const timestamp = record.updatedAt?.toDate();
      info.append(make('strong',record.name));
      if (timestamp) info.append(make('small',date.format(timestamp)));
      const controls = make('div');
      controls.className = 'actions';
      const open = make('button','Abrir para editar');
      open.onclick = () => {
        if (saving || !canReplace()) return;
        replace(record.data,record);
        dialog.close();
        message('project-status','');
        get('name').focus();
      };
      const duplicate = make('button','Duplicar');
      duplicate.onclick = async () => {
        if (!user || duplicate.disabled) return;
        duplicate.disabled = true;
        try {
          const suffix = ' (cópia)';
          const name = record.name.slice(0,120-suffix.length) + suffix;
          await store.addDoc(collection(user),{
            name,data:{...record.data,name},updatedAt:store.serverTimestamp(),revision:crypto.randomUUID()
          });
          await refresh('Cópia salva no histórico.');
        } catch (error) {
          message('history-status','Não foi possível duplicar o orçamento.');
          console.error(error);
        } finally {
          duplicate.disabled = false;
        }
      };
      controls.append(open,duplicate);
      row.append(info,controls);
      list.append(row);
    }
    if (!matches.length) list.append(make('p',term ? 'Nenhum orçamento encontrado.' : 'Nenhum orçamento salvo.'));
    get('history-more').hidden = matches.length <= shown;
  }

  async function refresh(success = '') {
    const request = ++generation;
    const account = user;
    list.replaceChildren();
    get('history-more').hidden = true;
    message('history-status','Carregando orçamentos…');
    try {
      const query = store.query(collection(account),store.orderBy('updatedAt','desc'));
      const result = await store.getDocsFromServer(query);
      if (generation !== request) return;
      projects = result.docs.map(item => ({...item.data(),id:item.id}));
      render();
      message('history-status',success);
    } catch (error) {
      if (generation === request) message('history-status','Não foi possível carregar o histórico. Feche e tente novamente.');
      console.error(error);
    }
  }

  function openHistory() {
    if (!user) {
      pendingHistory = true;
      openAccount();
      return;
    }
    pendingHistory = false;
    shown = 25;
    search.value = '';
    projects = [];
    dialog.showModal();
    void refresh();
  }

  get('history-open').onclick = openHistory;
  get('history-close').onclick = () => dialog.close();
  search.oninput = () => { shown = 25; render(); };
  get('history-more').onclick = () => { shown += 25; render(); };
  get('new-project').onclick = () => {
    if (saving || !canReplace()) return;
    replace(newData());
    message('project-status','');
    get('name').focus();
  };
  save.onclick = async () => {
    if (saving) return;
    if (!user) {
      openAccount();
      return;
    }
    const data = read();
    try {
      if (!data.name) throw Error('Informe o nome do orçamento antes de salvar.');
      validate(data);
    } catch (error) {
      message('project-status',error.message);
      if (!data.name) get('name').focus();
      return;
    }
    saving = true;
    save.disabled = true;
    const account = user;
    const previous = active;
    const revision = crypto.randomUUID();
    const write = {name:data.name,data,updatedAt:store.serverTimestamp(),revision};
    message('project-status','Salvando orçamento…');
    try {
      if (previous) {
        const ref = store.doc(collection(account),previous.id);
        await store.runTransaction(db,async transaction => {
          const snapshot = await transaction.get(ref);
          if (!snapshot.exists() || snapshot.data().revision !== previous.revision) {
            throw Error('Este orçamento mudou em outro dispositivo. Abra a versão mais recente no histórico antes de editar.');
          }
          transaction.set(ref,write);
        });
        active = {...write,id:previous.id};
      } else {
        const ref = await store.addDoc(collection(account),write);
        active = {...write,id:ref.id};
      }
      if (user?.uid !== account.uid) {
        active = undefined;
        return;
      }
      baseline = JSON.stringify(data);
      saveBinding();
      draftChanged(read());
      message('project-status','Orçamento salvo no histórico.');
      if (dialog.open) void refresh();
    } catch (error) {
      message('project-status',error.code
        ? 'Não foi possível salvar o orçamento. Verifique sua conexão e tente novamente.' : error.message);
      console.error(error);
    } finally {
      saving = false;
      save.disabled = false;
    }
  };

  return {
    draftChanged,
    openLegacy(data) {
      if (!saving) replace(data);
    },
    setSession(account,sdk,database) {
      if (user && account?.uid !== user.uid) {
        active = undefined;
        saveBinding();
        projects = [];
        generation += 1;
        if (dialog.open) dialog.close();
        draftChanged(read());
      }
      user = account;
      store = sdk;
      db = database;
      if (user && !active) {
        try {
          const binding = JSON.parse(localStorage.getItem(bindingKey));
          if (binding?.uid === user.uid) {
            active = {id:binding.id,revision:binding.revision};
            baseline = binding.baseline;
            draftChanged(read());
          }
        } catch {}
      }
      if (user && pendingHistory) {
        if (get('account').open) get('account').close();
        openHistory();
      }
    }
  };
}
