/**
 * main.js: máquina de estados, acessibilidade e carregamento.
 *
 * Telas (body[data-tela] e section[data-tela]): abertura -> escolha -> carta -> compartilhar.
 * "Tirar outra" volta para a escolha. O botão Voltar do navegador também navega entre telas.
 *
 * main.js decide QUE tela está visível (atributo hidden), o foco e os textos.
 * motion.js e bordado.js só animam e sempre devolvem Promises que resolvem no estado final.
 */
import { CARTAS, CAMADAS_COMUNS, comArtigo } from './cartas.js';
import * as motion from './motion.js';
import * as bordado from './bordado.js';
import * as compartilhar from './compartilhar.js';

const NOME_MAX = 24;
const LIMITE_BOTOES_MS = 4000;   // botões da tela 3 aparecem no máximo 4 s após a virada
const ESPERA_IMAGENS_MS = 1500;  // espera máxima pelas camadas antes de virar

/* ------------------------------------------------------------------ */
/* DOM                                                                 */
/* ------------------------------------------------------------------ */
const $ = (sel, raiz = document) => raiz.querySelector(sel);
const $$ = (sel, raiz = document) => Array.from(raiz.querySelectorAll(sel));

const telas = {
  abertura: $('#tela-abertura'),
  escolha: $('#tela-escolha'),
  carta: $('#tela-carta'),
  compartilhar: $('#tela-compartilhar'),
};
const titulosTela = {
  abertura: $('#abertura-titulo'),
  escolha: $('#escolha-titulo'),
  carta: $('#carta-titulo'),
  compartilhar: $('#compartilhar-titulo'),
};

const formNome = $('#form-nome');
const campoNome = $('#campo-nome');
const leque = $('#leque-escolha');
const versos = $$('.verso', leque);
const botaoVirar = $('#botao-virar');

const cartaEl = $('#carta');
const canvasBordado = $('[data-camada="bordado"]', cartaEl);
const camada = (nome) => $(`[data-camada="${nome}"]`, cartaEl);
const campoCarta = {
  nome: $('[data-carta-nome]', cartaEl),
  frase: $('[data-carta-frase]', cartaEl),
  hoje: $('[data-carta-hoje]', cartaEl),
  apoio: $('[data-carta-apoio]'),
};

const imagemStory = $('#imagem-story');
const statusCompartilhar = $('#compartilhar-status');
const anuncio = $('#anuncio');

/* ------------------------------------------------------------------ */
/* Estado (só em memória; o nome nunca é guardado)                      */
/* ------------------------------------------------------------------ */
const estado = {
  tela: 'abertura',
  nome: '',
  selecionada: 2,     // índice do verso selecionado na tela 2
  carta: null,        // carta atual (objeto de cartas.js)
  embaralhando: false, // true enquanto as cartas embaralham na tela 2
  ocupado: false,     // true durante a sequência de virada
  pontos: null,       // conteúdo de pontos.json (null se não carregou)
};

/* ------------------------------------------------------------------ */
/* Utilitários                                                         */
/* ------------------------------------------------------------------ */
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** Executa uma etapa de animação sem deixar um erro de outro módulo travar o fluxo. */
async function seguro(fn) {
  try { await fn(); } catch { /* motion/bordado nunca podem bloquear o fluxo */ }
}

function limparNome(valor) {
  return valor.replace(/\s+/g, ' ').trim().slice(0, NOME_MAX);
}

function anunciar(texto) {
  anuncio.textContent = '';
  // pequeno atraso para o leitor de tela perceber a mudança mesmo com texto repetido
  setTimeout(() => { anuncio.textContent = texto; }, 60);
}

function focar(el) {
  if (el) el.focus({ preventScroll: true });
}

/** Usa o fundo de 540 px quando a carta não passa de ~600 px reais na tela. */
function usarFundo540() {
  const larguraCarta = Math.min(window.innerWidth, window.innerHeight * 0.6 * (9 / 16) * 1.6);
  return larguraCarta * (window.devicePixelRatio || 1) <= 600;
}

function fundoDa(carta) {
  return usarFundo540() ? carta.img.fundo540 : carta.img.fundo;
}

/* ------------------------------------------------------------------ */
/* Carregamento                                                        */
/* ------------------------------------------------------------------ */
const precarregadas = new Set();

function precarregar(src) {
  if (!src || precarregadas.has(src)) return;
  precarregadas.add(src);
  const img = new Image();
  img.decoding = 'async';
  img.onerror = () => {};   // falha tratada na hora de exibir
  img.src = src;
}

/** Depois que a abertura carregou: pontos.json e as camadas das cartas em segundo plano. */
function carregarEmSegundoPlano() {
  fetch('/pontos.json')
    .then((r) => (r.ok ? r.json() : null))
    .then((dados) => { estado.pontos = dados && dados.camadas ? dados : null; })
    .catch(() => { estado.pontos = null; });

  [CAMADAS_COMUNS.moldura, CAMADAS_COMUNS.chaveEsq, CAMADAS_COMUNS.chaveDir].forEach(precarregar);
  CARTAS.forEach((c) => {
    precarregar(fundoDa(c));
    precarregar(c.img.bicho);
    precarregar(c.img.titulo);
  });
}

function agendarSegundoPlano() {
  const iniciar = () => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(carregarEmSegundoPlano, { timeout: 2000 });
    else setTimeout(carregarEmSegundoPlano, 300);
  };
  if (document.readyState === 'complete') iniciar();
  else window.addEventListener('load', iniciar, { once: true });
}

/** Imagem de camada: se falhar, some (a carta continua com os textos). */
function prepararCamadas() {
  $$('img[data-camada]', cartaEl).forEach((img) => {
    img.addEventListener('error', () => {
      img.classList.add('is-erro');
      if (img.dataset.camada === 'titulo') cartaEl.classList.add('sem-titulo-img');
    });
    img.addEventListener('load', () => {
      img.classList.remove('is-erro');
      if (img.dataset.camada === 'titulo') cartaEl.classList.remove('sem-titulo-img');
    });
  });
  imagemStory.addEventListener('error', () => imagemStory.classList.add('is-erro'));
  imagemStory.addEventListener('load', () => imagemStory.classList.remove('is-erro'));

}

/** Camadas comuns (não mudam entre cartas): só recebem src na primeira virada,
 *  para não pesar na abertura. O segundo plano já as pré-carrega. */
function aplicarCamadasComuns() {
  const pares = [['moldura', CAMADAS_COMUNS.moldura], ['chave-esq', CAMADAS_COMUNS.chaveEsq], ['chave-dir', CAMADAS_COMUNS.chaveDir]];
  pares.forEach(([nome, src]) => { const img = camada(nome); if (!img.getAttribute('src')) img.src = src; });
}

/** Espera uma imagem terminar (carregada ou com erro). */
function quandoPronta(img) {
  if (!img.getAttribute('src')) return Promise.resolve();
  if (img.complete) return Promise.resolve();
  return new Promise((r) => {
    img.addEventListener('load', r, { once: true });
    img.addEventListener('error', r, { once: true });
  });
}

/* ------------------------------------------------------------------ */
/* Textos                                                              */
/* ------------------------------------------------------------------ */
function tituloEscolha() {
  return estado.nome ? `${estado.nome}, escolha uma carta` : 'Escolha uma carta';
}

function tituloResultado(carta) {
  const tirou = `tirou ${comArtigo(carta)}!`;
  return estado.nome ? `${estado.nome}, você ${tirou}` : `Você ${tirou}`;
}

/** Coloca a carta sorteada no DOM e espera as camadas (até ESPERA_IMAGENS_MS). */
async function preencherCarta(carta) {
  cartaEl.dataset.bicho = carta.id;
  cartaEl.classList.remove('sem-titulo-img');
  aplicarCamadasComuns();

  const fundo = camada('fundo');
  const bicho = camada('bicho');
  const titulo = camada('titulo');
  fundo.src = fundoDa(carta);
  bicho.src = carta.img.bicho;
  titulo.src = carta.img.titulo;
  campoCarta.nome.textContent = carta.nome;
  campoCarta.frase.textContent = carta.frase;
  campoCarta.hoje.textContent = carta.paraHoje;
  campoCarta.apoio.textContent = carta.apoio;
  titulosTela.carta.textContent = tituloResultado(carta);

  // story da carta atual: começa a baixar já, para a tela 4 abrir pronta
  precarregar(carta.img.story);

  const camadas = $$('img[data-camada]', cartaEl);
  await Promise.race([
    Promise.all(camadas.map(quandoPronta)),
    espera(ESPERA_IMAGENS_MS),
  ]);
}

/* ------------------------------------------------------------------ */
/* Troca de telas                                                      */
/* ------------------------------------------------------------------ */
/** Mostra uma tela sem animação de saída (usado pelos fluxos que já animaram). */
function mostrarTela(nome, { empurrar = true } = {}) {
  Object.entries(telas).forEach(([chave, el]) => { el.hidden = chave !== nome; });
  document.body.dataset.tela = nome;
  estado.tela = nome;
  if (empurrar) history.pushState({ tela: nome }, '');
  window.scrollTo(0, 0);
}

/** Troca animada padrão: sai a atual, entra a nova, foco no título da nova. */
async function irPara(nome, { empurrar = true, junto = null } = {}) {
  const de = telas[estado.tela];
  if (estado.tela !== nome) await seguro(() => motion.sairTela(de));
  mostrarTela(nome, { empurrar });
  focar(titulosTela[nome]);
  const entrada = seguro(() => motion.entrarTela(telas[nome]));
  if (junto) await seguro(junto);   // começa junto com a entrada da tela
  await entrada;
}

/* ------------------------------------------------------------------ */
/* Tela 1 · Abertura                                                   */
/* ------------------------------------------------------------------ */
campoNome.addEventListener('input', () => {
  if (campoNome.value.length > NOME_MAX) campoNome.value = campoNome.value.slice(0, NOME_MAX);
});

formNome.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (estado.ocupado) return;
  estado.nome = limparNome(campoNome.value);
  campoNome.blur();
  await abrirEscolha();
});

/* ------------------------------------------------------------------ */
/* Tela 2 · Escolha                                                    */
/* ------------------------------------------------------------------ */
function selecionar(indice, { focarVerso = false } = {}) {
  const total = versos.length;
  const novo = ((indice % total) + total) % total;
  const anterior = versos[estado.selecionada];
  estado.selecionada = novo;
  versos.forEach((v, i) => {
    const marcado = i === novo;
    v.setAttribute('aria-checked', String(marcado));
    v.tabIndex = marcado ? 0 : -1;          // tabindex itinerante do radiogroup
    v.classList.toggle('is-selecionada', marcado);
  });
  const atual = versos[novo];
  if (focarVerso) focar(atual);
  if (atual !== anterior) motion.selecionar(atual, anterior);
}

function resetarEscolha() {
  versos.forEach((v) => { v.classList.remove('is-saindo'); v.style.removeProperty('visibility'); });
  selecionar(2);
}

async function abrirEscolha({ empurrar = true, voltas = 2 } = {}) {
  titulosTela.escolha.textContent = tituloEscolha();
  resetarEscolha();
  estado.embaralhando = true;
  await irPara('escolha', { empurrar, junto: () => motion.embaralhar(versos, { voltas }) });
  estado.embaralhando = false;
  if (estado.tela !== 'escolha' || estado.ocupado) return;   // saiu da tela no meio
  motion.iniciarEscolha(versos);
}

versos.forEach((v, i) => {
  v.addEventListener('click', () => { if (!estado.ocupado && !estado.embaralhando) selecionar(i, { focarVerso: true }); });
});

// tocar ou teclar durante o embaralhar pula direto para o leque aberto
['pointerdown', 'keydown'].forEach((tipo) => telas.escolha.addEventListener(tipo, () => {
  if (estado.embaralhando) motion.pular();
}, { capture: true }));

const TECLAS = {
  ArrowRight: +1, ArrowDown: +1, ArrowLeft: -1, ArrowUp: -1,
};

// Setas trocam a carta em qualquer ponto da tela 2; dentro do grupo o foco acompanha.
telas.escolha.addEventListener('keydown', (e) => {
  if (estado.ocupado || estado.embaralhando || e.altKey || e.ctrlKey || e.metaKey) return;
  const dentroDoGrupo = leque.contains(document.activeElement);
  let alvo = null;
  if (e.key in TECLAS) alvo = estado.selecionada + TECLAS[e.key];
  else if (dentroDoGrupo && e.key === 'Home') alvo = 0;
  else if (dentroDoGrupo && e.key === 'End') alvo = versos.length - 1;
  if (alvo === null) return;
  e.preventDefault();
  selecionar(alvo, { focarVerso: dentroDoGrupo });
});

botaoVirar.addEventListener('click', () => virar());

/* ------------------------------------------------------------------ */
/* Tela 3 · Virada e carta                                             */
/* ------------------------------------------------------------------ */
/** Número ao acaso entre 0 e n - 1. Mistura o gerador seguro do navegador com o instante
 *  exato do toque, para não depender só de Math.random. */
function acaso(n) {
  let v = Math.floor(performance.now() * 1000) ^ Date.now() ^ Math.floor(Math.random() * 4294967296);
  try { v ^= crypto.getRandomValues(new Uint32Array(1))[0]; } catch { /* sem gerador seguro: seguem os outros */ }
  v = Math.imul(v ^ (v >>> 16), 0x45d9f3b);
  v = Math.imul(v ^ (v >>> 16), 0x45d9f3b);
  return ((v ^ (v >>> 16)) >>> 0) % n;
}

/* Cartas que este aparelho já tirou: nenhuma volta antes de saírem as cinco, mesmo recarregando.
   Guarda só os ids das cartas (nunca o nome). Sem armazenamento, vale enquanto a página estiver aberta. */
const CHAVE_TIRADAS = 'baralho-tiradas';
let tiradas = [];
try {
  const salvas = JSON.parse(localStorage.getItem(CHAVE_TIRADAS));
  if (Array.isArray(salvas)) tiradas = salvas.filter((id) => CARTAS.some((c) => c.id === id));
} catch { /* sem armazenamento */ }

function sortear() {
  let opcoes = CARTAS.filter((c) => !tiradas.includes(c.id));
  if (!opcoes.length) {
    const ultima = tiradas[tiradas.length - 1];
    tiradas = [];
    opcoes = CARTAS.filter((c) => c.id !== ultima);
  }
  const carta = opcoes[acaso(opcoes.length)];
  tiradas.push(carta.id);
  try { localStorage.setItem(CHAVE_TIRADAS, JSON.stringify(tiradas)); } catch { /* sem armazenamento */ }
  return carta;
}

function pularAnimacoes() {
  motion.pular();
  bordado.pular();
}

function aoTocarDuranteVirada(e) {
  if (e.type === 'keydown' && (e.key === 'Tab' || e.key === 'Shift')) return;
  pularAnimacoes();
}

function ligarPulo() {
  telas.carta.addEventListener('pointerdown', aoTocarDuranteVirada);
  document.addEventListener('keydown', aoTocarDuranteVirada);
}

function desligarPulo() {
  telas.carta.removeEventListener('pointerdown', aoTocarDuranteVirada);
  document.removeEventListener('keydown', aoTocarDuranteVirada);
}

function cartaPronta() {
  telas.carta.dataset.fase = 'pronta';
  telas.carta.removeAttribute('aria-busy');
  telas.carta.removeAttribute('aria-label');
  telas.carta.setAttribute('aria-labelledby', 'carta-titulo');
}

function prepararTelaCarta() {
  bordado.limpar(cartaEl, canvasBordado);
  motion.pararDetalhe();
  cartaEl.classList.remove('is-virada');
  telas.carta.dataset.fase = 'virando';
  telas.carta.setAttribute('aria-busy', 'true');
  // enquanto vira, a região não usa o título como rótulo (o resultado é anunciado ao virar)
  telas.carta.removeAttribute('aria-labelledby');
  telas.carta.setAttribute('aria-label', 'Sua carta');
}

async function virar() {
  if (estado.ocupado || estado.embaralhando || estado.tela !== 'escolha') return;
  estado.ocupado = true;
  botaoVirar.disabled = true;

  const carta = sortear();
  estado.carta = carta;

  const escolhida = versos[estado.selecionada];
  const outras = versos.filter((v) => v !== escolhida);
  const origem = escolhida.getBoundingClientRect();

  motion.pararEscolha();
  prepararTelaCarta();
  await Promise.all([
    preencherCarta(carta),
    seguro(() => motion.sairEscolha(escolhida, outras)),
  ]);

  mostrarTela('carta');
  focar(telas.carta);          // foco na região da carta enquanto ela vira
  ligarPulo();

  const limite = setTimeout(cartaPronta, LIMITE_BOTOES_MS);

  await seguro(() => motion.virarCarta(cartaEl, { origem }));
  cartaEl.classList.add('is-virada');   // garante a frente visível mesmo se motion falhar
  anunciar(`${tituloResultado(carta)} ${carta.frase} Para hoje: ${carta.paraHoje}`);

  await seguro(() => bordado.bordar({ carta: cartaEl, canvas: canvasBordado, pontos: estado.pontos, bicho: carta.id }));
  cartaEl.classList.remove('is-bordando');
  if (telas.carta.dataset.fase === 'virando') telas.carta.dataset.fase = 'revelando';
  await seguro(() => motion.revelarTexto(telas.carta));

  clearTimeout(limite);
  cartaPronta();
  desligarPulo();
  motion.iniciarDetalhe(cartaEl, carta.id);

  botaoVirar.disabled = false;
  estado.ocupado = false;
}

/** Mostra a tela 3 direto no estado final (usado pelo Voltar do navegador). */
function mostrarCartaPronta({ empurrar = false } = {}) {
  cartaEl.classList.add('is-virada');
  cartaPronta();
  mostrarTela('carta', { empurrar });
  focar(titulosTela.carta);
  if (estado.carta) motion.iniciarDetalhe(cartaEl, estado.carta.id);
}

$('#botao-outra').addEventListener('click', async () => {
  if (estado.ocupado) return;
  motion.pararDetalhe();
  bordado.limpar(cartaEl, canvasBordado);
  await abrirEscolha({ voltas: 1 });
});

$('#botao-compartilhar').addEventListener('click', async () => {
  if (estado.ocupado || !estado.carta) return;
  abrirCompartilhar();
});

/* ------------------------------------------------------------------ */
/* Tela 4 · Compartilhar                                               */
/* ------------------------------------------------------------------ */
function prepararCompartilhar() {
  const carta = estado.carta;
  imagemStory.classList.remove('is-erro');
  imagemStory.src = carta.img.story;
  imagemStory.alt = `Carta ${comArtigo(carta).replace(/^./, (l) => l.toUpperCase())}: ${carta.frase} Para hoje: ${carta.paraHoje}`;
  statusCompartilhar.textContent = '';
  compartilhar.preparar(carta);   // arquivo do story em memória antes do clique (Safari exige share logo após o toque)
}

async function abrirCompartilhar({ empurrar = true } = {}) {
  motion.pararDetalhe();
  prepararCompartilhar();
  await irPara('compartilhar', { empurrar });
}

const ACOES = {
  story: compartilhar.postarNoStory,
  amigo: compartilhar.mandarParaAmigo,
  baixar: compartilhar.baixarImagem,
};

$$('[data-acao]', telas.compartilhar).forEach((botao) => {
  botao.addEventListener('click', async () => {
    const acao = ACOES[botao.dataset.acao];
    if (!acao || !estado.carta || botao.getAttribute('aria-disabled') === 'true') return;
    botao.setAttribute('aria-disabled', 'true');
    statusCompartilhar.textContent = '';
    let res = null;
    // avisar: texto de ajuda mostrado antes de a folha de compartilhar abrir
    const avisar = (texto) => { statusCompartilhar.textContent = texto; };
    try { res = await acao(estado.carta, { avisar }); } catch { res = null; }
    botao.removeAttribute('aria-disabled');
    // mensagem vazia (cancelou) também limpa a ajuda
    statusCompartilhar.textContent = (res && res.mensagem) || '';
  });
});

/* ------------------------------------------------------------------ */
/* Histórico (botão Voltar do navegador)                               */
/* ------------------------------------------------------------------ */
window.addEventListener('popstate', (e) => {
  const telaAlvo = (e.state && e.state.tela) || 'abertura';
  if (estado.ocupado) {
    // durante a virada: termina as animações e mantém a tela da carta
    pularAnimacoes();
    history.pushState({ tela: 'carta' }, '');
    return;
  }
  if (estado.embaralhando) motion.pular();
  motion.pararEscolha();
  motion.pararDetalhe();
  if (telaAlvo === 'abertura') {
    mostrarTela('abertura', { empurrar: false });
    focar(titulosTela.abertura);
  } else if (telaAlvo === 'escolha') {
    bordado.limpar(cartaEl, canvasBordado);
    titulosTela.escolha.textContent = tituloEscolha();
    resetarEscolha();
    mostrarTela('escolha', { empurrar: false });
    focar(titulosTela.escolha);
    motion.iniciarEscolha(versos);
  } else if (telaAlvo === 'carta' && estado.carta) {
    mostrarCartaPronta();
  } else if (telaAlvo === 'compartilhar' && estado.carta) {
    prepararCompartilhar();
    mostrarTela('compartilhar', { empurrar: false });
    focar(titulosTela.compartilhar);
  } else {
    mostrarTela('abertura', { empurrar: false });
    focar(titulosTela.abertura);
  }
});

/* ------------------------------------------------------------------ */
/* Início                                                              */
/* ------------------------------------------------------------------ */
function iniciar() {
  history.replaceState({ tela: 'abertura' }, '');
  prepararCamadas();
  selecionar(2);
  motion.iniciar({ raiz: document.body });
  seguro(() => motion.entrarAbertura(telas.abertura));
  agendarSegundoPlano();
}

iniciar();
