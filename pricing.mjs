export const groups = [
  ['Material e impressão', [
    ['weight','Filamento por peça com suportes','g',85], ['spool','Preço do filamento','R$/kg',100],
    ['print','Impressão por tentativa e por peça','h',4], ['power','Potência média durante impressão','W',120],
    ['energy','Tarifa efetiva de energia','R$/kWh',1], ['failure','Taxa de falhas de impressão','%',5]
  ]],
  ['Máquina e estrutura', [
    ['machine','Custo de aquisição da máquina','R$',2400], ['residual','Valor residual da máquina','R$',200],
    ['lifetime','Vida útil produtiva','h',5000], ['maintenance','Manutenção, peças e ferramentas','R$/h',0.25],
    ['overhead','Custos indiretos mensais','R$/mês',100], ['monthlyHours','Horas de impressão por mês','h',200]
  ]],
  ['Trabalho manual', [
    ['model','Modelagem por lote','min',30], ['setup','Fatiamento e preparação por lote','min',10],
    ['operator','Operação por tentativa e por peça','min',3], ['finish','Acabamento e controle por peça','min',8],
    ['labor','Valor da hora de trabalho','R$/h',40]
  ]],
  ['Embalagem e venda', [
    ['extras','Insumos e acessórios por peça','R$',1], ['pack','Embalagem por peça','R$',2],
    ['license','Licenças e outros gastos por lote','R$',0], ['shipping','Outros custos fixos por lote','R$',0],
    ['freight','Frete pago pelo vendedor por lote','R$',0], ['platformUnitFee','Tarifa fixa da plataforma por peça','R$',0],
    ['platformOrderFee','Tarifa fixa da plataforma por pedido','R$',0],
    ['tax','Tributos efetivos sobre a venda','%',0], ['market','Comissão, pagamento e outras taxas variáveis','%',0],
    ['returns','Reserva para devoluções e garantia','%',2], ['margin','Margem de lucro desejada sobre a venda','%',25]
  ]]
];
export const defaults = Object.fromEntries([
  ['name','Suporte de mesa'],['quantity',1],['filaments',[]],
  ...groups.flatMap(([,fields]) => fields.map(([key,,,value]) => [key,value]))
]);

export function calculate(p) {
  const numeric = Object.keys(defaults).filter(key => key !== 'name' && key !== 'filaments');
  if (numeric.some(key => !Number.isFinite(p[key]) || p[key] < 0)) throw Error('Preencha todos os campos com valores válidos e não negativos.');
  if (!Number.isSafeInteger(p.quantity) || p.quantity < 1) throw Error('Informe uma quantidade inteira a partir de 1.');
  if (!p.lifetime || !p.monthlyHours) throw Error('Informe a vida útil e as horas mensais acima de zero.');
  if (p.residual > p.machine) throw Error('O valor residual deve ser igual ou inferior ao custo de aquisição.');
  if (p.failure >= 100) throw Error('A taxa de falhas deve ser inferior a 100%.');
  const variable = (p.tax + p.market + p.returns) / 100;
  const margin = p.margin / 100;
  if (variable + margin >= 1) throw Error('A soma das taxas sobre a venda e da margem deve ser inferior a 100%.');
  const materials = p.filaments ?? [];
  if (!Array.isArray(materials) || materials.some(row => !row || !Number.isFinite(row.grams)
    || !Number.isFinite(row.rate) || row.grams < 0 || row.rate < 0)) {
    throw Error('Preencha a gramagem e o preço por quilo dos filamentos adicionais.');
  }
  const rows = [
    ['Filamento principal', p.weight / 1000 * p.spool],
    ...materials.map(row => ['Filamento adicional' + (row.name ? ' · ' + row.name : ''), row.grams / 1000 * row.rate]),
    ['Energia elétrica', p.print * p.power / 1000 * p.energy],
    ['Depreciação', p.print * (p.machine - p.residual) / p.lifetime],
    ['Manutenção e estrutura', p.print * (p.maintenance + p.overhead / p.monthlyHours)],
    ['Operação da impressora', p.operator / 60 * p.labor]
  ];
  const attempt = rows.reduce((sum, [, amount]) => sum + amount, 0);
  rows.push(
    ['Reserva para falhas', attempt * p.failure / (100 - p.failure)],
    ['Modelagem e preparação', (p.model + p.setup) / 60 * p.labor / p.quantity],
    ['Acabamento e controle', p.finish / 60 * p.labor],
    ['Insumos e embalagem', p.extras + p.pack],
    ['Frete', p.freight / p.quantity],
    ['Tarifas fixas da plataforma', p.platformUnitFee + p.platformOrderFee / p.quantity],
    ['Licenças e outros gastos', (p.license + p.shipping) / p.quantity]
  );
  const cost = rows.reduce((sum, [, amount]) => sum + amount, 0);
  const ceilCents = amount => Math.ceil(amount * 100) / 100;
  const minimum = ceilCents(cost / (1 - variable));
  const price = ceilCents(cost / (1 - variable - margin));
  const total = price * p.quantity;
  if (![minimum, price, total].every(Number.isFinite)) throw Error('Os valores informados são grandes demais para calcular.');
  return {rows, cost, minimum, price, total, profit: price * (1 - variable) - cost};
}

