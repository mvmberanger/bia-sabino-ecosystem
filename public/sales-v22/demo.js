'use strict';

const byId = id => document.getElementById(id);
const products = [...document.querySelectorAll('#selection [aria-pressed]')];
const steps = [...document.querySelectorAll('#process li')];
let selected;
let timer;

products.forEach(button => button.addEventListener('click', () => {
  selected = button;
  products.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  byId('units').disabled = false;
}));

function showResult() {
  clearInterval(timer);
  byId('process').hidden = true;
  byId('result').hidden = false;
  byId('summary').focus({preventScroll: true});
  byId('result').scrollIntoView({block: 'nearest'});
}

function simulate(quantity) {
  if (!selected) return;
  byId('summary').textContent = selected.textContent + ' · ' + quantity + ' unidades';
  byId('picked').src = selected.querySelector('img').src;
  byId('selection').hidden = true;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return showResult();
  byId('process').hidden = false;
  byId('process').focus({preventScroll: true});
  steps.forEach(item => item.classList.remove('done'));
  let index = 0;
  steps[index].classList.add('done');
  timer = setInterval(() => {
    index++;
    if (index === steps.length) return showResult();
    steps[index].classList.add('done');
  }, 430);
}

document.querySelectorAll('#units button').forEach(button =>
  button.addEventListener('click', () => simulate(button.textContent)));
document.querySelector('#process button').addEventListener('click', showResult);
document.querySelector('#result button').addEventListener('click', () => {
  byId('result').hidden = true;
  byId('selection').hidden = false;
  selected.focus();
});

const modules = [
  ['Compras', 'M2 3h3l3 13h11l3-10H6 M9 20h1 M18 20h1',
   'Lista de compras', 'Confira os itens em comum entre os pedidos antes de ir ao mercado.',
   ['Produção selecionada', 'Itens agrupados', 'Conferência do estoque']],
  ['Preços', 'M4 3h16v18H4z M8 7h8 M8 12h1 M15 12h1 M8 16h1 M15 16h1',
   'Simulação de preço', 'Veja o efeito de um desconto na margem antes de responder à cliente.',
   ['Custos editáveis', 'Margem desejada', 'Preço sugerido']],
  ['Fichas', 'M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h4',
   'Fichas técnicas', 'Organize o rendimento e os custos de cada produto do seu cardápio.',
   ['Brownietone', 'Panetone artesanal', 'Chocotone trufado']],
  ['Estoque', 'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10',
   'Controle de estoque', 'Confira o que já tem e acompanhe as validades antes de repor.',
   ['Entradas', 'Embalagens', 'Validades a conferir']],
  ['Encomendas', 'M3 5h18v16H3z M3 10h18 M8 3v4 M16 3v4 M8 15l3 3 5-5',
   'Agenda de pedidos', 'Consulte as retiradas combinadas antes de prometer outra entrega.',
   ['Sexta · Brownietone', 'Sábado · Panetone', 'Domingo · Trufado']],
  ['Financeiro', 'M3 5h18v15H3z M3 9h18 M15 14h3',
   'Movimento de caixa', 'Separe os pagamentos previstos do dinheiro que já entrou.',
   ['A receber', 'A pagar', 'Entradas e saídas']],
  ['Marketing', 'M3 9l17-6v18L3 15z M6 16l2 5h4l-2-5',
   'Seu cardápio em PDF', 'Monte uma apresentação dos seus produtos para enviar às clientes.',
   ['Escolher produtos', 'Personalizar cardápio', 'Preparar PDF']]
];

function renderModule(index) {
  const [, , title, benefit, rows] = modules[index];
  const screen = byId('screen');
  const heading = document.createElement('h3');
  heading.textContent = title;
  const copy = document.createElement('p');
  copy.textContent = benefit;
  const list = document.createElement('ul');
  rows.forEach(label => {
    const row = document.createElement('li');
    row.textContent = label;
    list.append(row);
  });
  screen.replaceChildren(heading, list, copy);
  screen.dataset.module = index;
  [...byId('modules').children].forEach((button, i) =>
    button.setAttribute('aria-pressed', String(index === i)));
}

modules.forEach(([label, path], index) => {
  const button = document.createElement('button');
  button.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" d="' + path + '"/></svg>';
  button.append(label);
  button.setAttribute('aria-controls', 'screen');
  button.addEventListener('click', () => renderModule(index));
  byId('modules').append(button);
});
renderModule(0);

const heroAction = document.querySelector('.hero .btn');
const stickyAction = document.querySelector('.sticky');

function syncStickyAction() {
  const hide = heroAction.getBoundingClientRect().bottom > 0;
  if (stickyAction.hidden !== hide) stickyAction.hidden = hide;
}

window.addEventListener('scroll', syncStickyAction, {passive: true});
window.addEventListener('resize', syncStickyAction);
window.addEventListener('pageshow', syncStickyAction);
syncStickyAction();
