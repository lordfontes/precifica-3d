const catalog = [
  {id:'filaments', title:'Filamentos', shared:true, fields:[
    ['type','Tipo','text'], ['color','Cor','text'], ['brand','Marca','text'], ['spool','Valor do quilo (R$)','number']
  ]},
  {id:'machines', title:'Máquinas', shared:true, fields:[
    ['name','Nome ou modelo','text'], ['machine','Aquisição (R$)','number'],
    ['residual','Valor residual (R$)','number'], ['lifetime','Vida útil (h)','positive'],
    ['power','Potência média (W)','number'], ['maintenance','Manutenção (R$/h)','number']
  ]},
  {id:'labor', title:'Custos manuais', fields:[
    ['name','Nome da operação ou tabela','text'], ['labor','Valor da hora (R$)','number'],
    ['model','Modelagem por lote (min)','number'], ['setup','Preparação por lote (min)','number'],
    ['operator','Operação por tentativa (min)','number'], ['finish','Acabamento por peça (min)','number']
  ]},
  {id:'platforms', title:'Plataformas de venda', fields:[
    ['name','Plataforma','platform'], ['offer','Plano ou categoria','optional'],
    ['market','Comissão total (%)','percent'], ['platformUnitFee','Tarifa fixa por peça (R$)','number'],
    ['platformOrderFee','Tarifa fixa por pedido (R$)','number']
  ]},
  {id:'packaging', title:'Embalagens', fields:[
    ['name','Embalagem','text'], ['pack','Custo por peça (R$)','number']
  ]},
  {id:'energy', title:'Energia', fields:[
    ['name','Cidade, distribuidora e classe','text'], ['energy','Tarifa efetiva (R$/kWh)','number']
  ]},
  {id:'shipping', title:'Envio', fields:[
    ['name','Transportadora, serviço ou região','text'], ['freight','Valor pago pelo vendedor por lote (R$)','number']
  ]}
];

const el = (tag, text) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
};

const money = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
let printTarget;

function printLabel(row) {
  printTarget?.remove();
  printTarget = el('section');
  printTarget.className = 'filament-label';
  printTarget.append(el('h1', row.type), el('p', row.color), el('p', row.brand),
    el('p', money.format(row.spool) + ' / kg'));
  document.body.append(printTarget);
  window.print();
}

window.addEventListener('afterprint', () => {
  printTarget?.remove();
  printTarget = undefined;
});

function rowTitle(section, row) {
  if (section.id === 'filaments') return [row.type, row.color, row.brand].join(' · ');
  return row.offer ? row.name + ' · ' + row.offer : row.name;
}

function quoteOption(section, row) {
  const values = Object.fromEntries(section.fields
    .filter(([,,type]) => ['number','positive','percent'].includes(type))
    .map(([key]) => [key,row[key]]));
  const material = section.id === 'filaments' ? {type:row.type,color:row.color,brand:row.brand} : undefined;
  return {id:row.id, label:rowTitle(section,row), values, ...(material ? {material} : {})};
}

export function createCatalog({button, apply, addMaterial, openAccount, onChange}) {
  let user, store, db;
  let revision = 0;
  let displayed = catalog[0];
  const dialog = el('dialog');
  dialog.className = 'catalog-dialog';
  const title = el('h2', 'Cadastros');
  const selection = el('select');
  selection.setAttribute('aria-label', 'Categoria de cadastro');
  for (const section of catalog) {
    const option = el('option', section.title);
    option.value = section.id;
    selection.append(option);
  }
  const scope = el('p');
  const form = el('form');
  const list = el('div');
  const status = el('p');
  status.setAttribute('role','status');
  const close = el('button','Fechar');
  close.onclick = () => dialog.close();
  dialog.append(title,selection,scope,form,status,list,close);
  document.body.append(dialog);

  function collection(section, uid) {
    return section.shared
      ? store.collection(db, 'sharedCatalog', section.id, 'items')
      : store.collection(db, 'users', uid, 'catalog', section.id, 'items');
  }

  async function records(section, account) {
    const snapshot = await store.getDocsFromServer(collection(section, account.uid));
    return snapshot.docs.map(item => ({...item.data().data, id:item.id, owner:item.data().owner}))
      .sort((left,right) => rowTitle(section,left).localeCompare(rowTitle(section,right),'pt-BR'));
  }

  async function render(section, editing) {
    const current = ++revision;
    const account = user;
    displayed = section;
    selection.value = section.id;
    scope.textContent = section.shared
      ? 'Visível para todos os usuários com conta. Cada pessoa pode editar os itens que cadastrou.'
      : 'Cadastro privado da sua conta.';
    status.textContent = '';
    form.replaceChildren();
    list.replaceChildren();
    if (!account) {
      status.textContent = 'Entre na sua conta para usar os cadastros.';
      const signin = el('button','Entrar na conta');
      signin.type = 'button';
      signin.onclick = () => { dialog.close(); openAccount(); };
      list.append(signin);
      return;
    }

    const grid = el('div');
    grid.className = 'fields';
    const fields = section.fields.map(([key,label,type]) => {
      const caption = el('label', label);
      const control = el('input');
      control.name = key;
      control.required = type !== 'optional';
      if (type === 'platform') {
        const options = el('datalist');
        options.id = 'sales-platforms';
        for (const value of ['Mercado Livre','Shopee','TikTok Shop','Venda direta']) {
          const option = el('option');
          option.value = value;
          options.append(option);
        }
        control.setAttribute('list',options.id);
        caption.append(options);
      }
      const numeric = ['number','positive','percent'].includes(type);
      if (numeric) {
        control.type = 'number';
        control.inputMode = 'decimal';
        control.step = 'any';
        control.min = type === 'positive' ? '0.01' : '0';
        if (type === 'percent') control.max = '99.99';
      } else {
        control.maxLength = 120;
        control.pattern = control.required ? '.*\\S.*' : '.*';
      }
      control.value = editing?.[key] ?? (numeric && type !== 'positive' ? 0 : '');
      caption.append(control);
      grid.append(caption);
      return [key, control, numeric];
    });
    const buttons = el('div');
    buttons.className = 'actions';
    const save = el('button', editing ? 'Salvar alterações' : 'Cadastrar');
    save.type = 'submit';
    buttons.append(save);
    if (editing) {
      const cancel = el('button','Cancelar edição');
      cancel.type = 'button';
      cancel.onclick = () => render(section);
      buttons.append(cancel);
    }
    if (section.id === 'energy' && !editing) {
      const preset = el('button','Preencher com a referência de Indaiatuba');
      preset.type = 'button';
      preset.onclick = () => {
        form.elements.namedItem('name').value = 'Indaiatuba · CPFL Piratininga B1';
        form.elements.namedItem('energy').value = '0.75882';
      };
      buttons.append(preset);
    }
    form.append(grid,buttons);
    form.onsubmit = async event => {
      event.preventDefault();
      if (current !== revision) return;
      const data = Object.fromEntries(fields.map(([key,field,numeric]) =>
        [key, numeric ? field.valueAsNumber : field.value.trim()]));
      if (section.id === 'machines' && data.residual > data.machine) {
        status.textContent = 'O valor residual deve ser igual ou inferior ao de aquisição.';
        return;
      }
      save.disabled = true;
      try {
        const ref = collection(section, account.uid);
        const payload = {data, updatedAt:store.serverTimestamp(), owner:account.uid};
        if (editing) await store.updateDoc(store.doc(ref, editing.id), payload);
        else await store.addDoc(ref, payload);
        onChange?.(section.id);
        if (current === revision) {
          void render(section);
          status.textContent = 'Cadastro salvo.';
        }
      } catch (error) {
        if (current === revision) status.textContent = 'Não foi possível salvar o cadastro. Verifique sua conexão.';
        console.error(error);
      } finally {
        save.disabled = false;
      }
    };

    try {
      const items = await records(section, account);
      if (current !== revision) return;
      if (!items.length) list.append(el('p','Nenhum item cadastrado.'));
      for (const row of items) {
        const card = el('article');
        card.className = 'catalog-row';
        card.append(el('strong', rowTitle(section, row)));
        const values = section.fields.filter(([key,,type]) => ['number','positive','percent'].includes(type))
          .map(([key,label]) => label + ' ' + row[key]);
        card.append(el('p', values.join(' · ')));
        const actions = el('div');
        actions.className = 'actions';
        const use = el('button','Usar no orçamento');
        use.onclick = () => {
          apply(section.id, quoteOption(section,row));
          dialog.close();
        };
        actions.append(use);
        if (section.id === 'filaments') {
          use.textContent = 'Usar no filamento principal';
          const extra = el('button','Adicionar como outro filamento');
          extra.onclick = () => {
            dialog.close();
            addMaterial(quoteOption(section,row));
          };
          actions.append(extra);
        }
        if (section.id === 'filaments') {
          const label = el('button','Imprimir etiqueta');
          label.onclick = () => printLabel(row);
          actions.append(label);
        }
        if (row.owner === account.uid) {
          const edit = el('button','Editar');
          edit.onclick = () => render(section,row);
          const remove = el('button','Excluir');
          remove.onclick = async () => {
            if (!window.confirm('Excluir este cadastro?')) return;
            remove.disabled = true;
            try {
              await store.deleteDoc(store.doc(collection(section,account.uid),row.id));
              onChange?.(section.id);
              if (current === revision) await render(section);
            } catch (error) {
              if (current === revision) status.textContent = 'Não foi possível excluir o cadastro.';
              console.error(error);
              remove.disabled = false;
            }
          };
          actions.append(edit,remove);
        }
        card.append(actions);
        list.append(card);
      }
    } catch (error) {
      if (current === revision) status.textContent = 'Não foi possível carregar os cadastros. Verifique sua conexão.';
      console.error(error);
    }
  }

  selection.onchange = () => render(catalog.find(section => section.id === selection.value));
  button.onclick = () => {
    dialog.showModal();
    void render(displayed);
  };
  return {
    async options(kind) {
      if (!user) return [];
      const section = catalog.find(item => item.id === kind);
      return (await records(section,user)).map(row => quoteOption(section,row));
    },
    setSession(account, sdk, database) {
      user = account;
      store = sdk;
      db = database;
      if (dialog.open) void render(displayed);
    }
  };
}
