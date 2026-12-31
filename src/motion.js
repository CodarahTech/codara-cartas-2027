/**
 * motion.js: animações do Baralho da Floresta (GSAP).
 *
 * - Toda função que anima devolve uma Promise que resolve no estado final e nunca rejeita.
 * - pular() leva tudo ao fim na hora.
 * - Movimento reduzido: sem parallax, flutuação nem detalhe vivo; só opacidade curta.
 * - Só transform e opacity são animados.
 *
 * Os versos e as cartas do leque são posicionados pelo CSS com `translate` e `rotate`.
 * O GSAP absorveria essas propriedades, então neles ele anima um objeto de pose e
 * só `transform` é escrito no elemento.
 */
import { gsap } from 'gsap';
import { criarPonto, ultimosPontos } from './bordado.js';

export function reduzido() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/* ------------------------------------------------------------------ */
/* Controle: promessas puláveis                                        */
/* ------------------------------------------------------------------ */
const emCurso = new Set();
let pulou = false;

/** Resolve quando a linha do tempo termina, é pulada ou os quadros param. */
function rodar(tl) {
  return new Promise((resolve) => {
    let feito = false;
    let guarda = 0;
    const fim = () => {
      if (feito) return;
      feito = true;
      clearTimeout(guarda);
      emCurso.delete(fim);
      try { tl.progress(1); } catch { /* já no estado final */ }
      resolve();
    };
    emCurso.add(fim);
    guarda = setTimeout(fim, tl.totalDuration() * 1000 + 60);
    tl.eventCallback('onComplete', fim);
  });
}

export function pular() {
  pulou = true;
  Array.from(emCurso).forEach((fim) => fim());
}

/* ------------------------------------------------------------------ */
/* Pose (elementos posicionados pelo CSS)                              */
/* ------------------------------------------------------------------ */
const poses = new Map();

function pose(el) {
  let p = poses.get(el);
  if (!p) {
    p = { x: 0, y: 0, r: 0, s: 1, o: 1, boiaY: 0, boiaR: 0 };
    p.pintar = () => {
      el.style.transform = `translate3d(${p.x}px, ${p.y + p.boiaY}px, 0) rotate(${p.r + p.boiaR}deg) scale(${p.s})`;
      if (p.o === 1) el.style.removeProperty('opacity');
      else el.style.opacity = String(p.o);
    };
    poses.set(el, p);
  }
  return p;
}

function soltar(el) {
  const p = poses.get(el);
  if (p) gsap.killTweensOf(p);
  poses.delete(el);
  el.style.removeProperty('transform');
  el.style.removeProperty('opacity');
}

/* ------------------------------------------------------------------ */
/* Parallax das folhas                                                 */
/* ------------------------------------------------------------------ */
let folhas = null;

export function iniciar({ raiz } = {}) {
  if (!raiz || folhas || reduzido()) return;
  folhas = document.createElement('div');
  folhas.setAttribute('aria-hidden', 'true');
  const arquivo = window.innerWidth >= 768 ? 'fundo-verso' : 'fundo-verso-540';
  Object.assign(folhas.style, {
    position: 'fixed',
    inset: '-24px',
    zIndex: '-1',
    pointerEvents: 'none',
    background: `url('/img/${arquivo}.webp') center / cover`,
  });
  raiz.prepend(folhas);
  // a camada cobre a tela toda: enquanto ela existe, o body não pinta o mesmo fundo por baixo
  const fundoUnico = () => {
    folhas.style.display = reduzido() ? 'none' : '';
    document.body.style.backgroundImage = reduzido() ? '' : 'none';
    // html mantém a cor de fundo; o body precisa ficar transparente para a camada aparecer
    document.body.style.backgroundColor = reduzido() ? '' : 'transparent';
  };
  fundoUnico();

  const moverX = gsap.quickTo(folhas, 'x', { duration: 1.1, ease: 'power3.out' });
  const moverY = gsap.quickTo(folhas, 'y', { duration: 1.1, ease: 'power3.out' });
  const limitar = (v) => Math.max(-1, Math.min(1, v));
  const mover = (x, y) => {
    if (reduzido()) return;
    moverX(limitar(x) * 14);
    moverY(limitar(y) * 14);
  };
  const ponteiro = (e) => mover(1 - (2 * e.clientX) / window.innerWidth, 1 - (2 * e.clientY) / window.innerHeight);
  window.addEventListener('pointermove', ponteiro, { passive: true });
  window.addEventListener('pointerdown', ponteiro, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (e.touches && e.touches[0]) ponteiro(e.touches[0]);
  }, { passive: true });
  // inclinação: só onde o navegador entrega sem pedir permissão
  window.addEventListener('deviceorientation', (e) => {
    if (e.gamma == null || e.beta == null) return;
    mover(-e.gamma / 25, -(e.beta - 45) / 25);
  }, { passive: true });
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', fundoUnico);
}

/* ------------------------------------------------------------------ */
/* Abertura e troca de telas                                           */
/* ------------------------------------------------------------------ */
export function entrarAbertura(tela) {
  const cartas = tela ? Array.from(tela.querySelectorAll('[data-leque-carta]')) : [];
  if (!cartas.length || reduzido()) return Promise.resolve();
  const tl = gsap.timeline();
  const ordem = [1, 0, 2];          // a do meio primeiro, depois as laterais abrem
  cartas.forEach((el, i) => {
    const lado = i - 1;             // -1 esquerda, 0 meio, 1 direita
    const p = pose(el);
    Object.assign(p, { x: -lado * el.offsetWidth * 0.4, r: -lado * 12, y: 60, s: 0.92, o: 0 });
    p.pintar();
    tl.to(p, { x: 0, r: 0, y: 0, s: 1, o: 1, duration: 0.85, ease: 'back.out(1.15)', onUpdate: p.pintar }, ordem.indexOf(i) * 0.16);
  });
  return rodar(tl).then(() => cartas.forEach(soltar));
}

export function sairTela(tela) {
  if (!tela) return Promise.resolve();
  const vars = reduzido() ? { opacity: 0, duration: 0.1 } : { opacity: 0, y: -10, duration: 0.18, ease: 'power1.in' };
  const tl = gsap.timeline().to(tela, vars);
  // main.js esconde a tela logo depois de a Promise resolver; só então limpamos
  return rodar(tl).then(() => {
    // se a tela já voltou a aparecer, quem manda nela é entrarTela
    setTimeout(() => { if (tela.hidden) gsap.set(tela, { clearProps: 'transform,opacity' }); }, 0);
  });
}

export function entrarTela(tela) {
  if (!tela) return Promise.resolve();
  tela.querySelectorAll('.verso').forEach(soltar);
  const menos = reduzido();
  const tl = gsap.timeline().fromTo(
    tela,
    { opacity: 0, y: menos ? 0 : 14 },
    { opacity: 1, y: 0, duration: menos ? 0.15 : 0.28, ease: 'power2.out' },
  );
  return rodar(tl).then(() => { gsap.set(tela, { clearProps: 'transform,opacity' }); });
}

/* ------------------------------------------------------------------ */
/* Escolha                                                             */
/* ------------------------------------------------------------------ */
let boias = [];
let medida = null;                  // tamanho e giro da escolhida, para a virada partir dali

const SUBIDA = { y: -16, s: 1.03 };

export function iniciarEscolha(versos) {
  pararEscolha();
  versos.forEach(soltar);
  versos.forEach((el, i) => {
    const marcada = el.classList.contains('is-selecionada');
    const p = pose(el);
    if (reduzido()) {
      if (marcada) { Object.assign(p, SUBIDA); p.pintar(); }
      return;
    }
    if (marcada) gsap.to(p, { ...SUBIDA, duration: 0.4, ease: 'back.out(1.6)', onUpdate: p.pintar });
    boias.push(gsap.to(p, {
      boiaY: -4 - (i % 2) * 1.5,
      boiaR: i % 2 ? -0.6 : 0.6,
      duration: 1.9 + i * 0.14,
      delay: i * 0.2,
      ease: 'sine.inOut',
      yoyo: true,
      repeat: -1,
      onUpdate: p.pintar,
    }));
  });
}

/* Embaralhar: o monte se divide em dois, as metades se entrelaçam e as cartas abrem no leque. */
const CARTAS_EXTRAS = 4;            // versos só de enfeite, para o monte ter volume

/** Leva uma carta a um ponto do monte (centro do leque), descontando a pose do CSS. */
function posarNoMonte(el) {
  const css = getComputedStyle(el);
  const giro = parseFloat(css.rotate) || 0;
  const [tx = 0, ty = 0] = css.translate === 'none' ? [] : css.translate.split(' ').map((v, i) => (
    v.endsWith('%') ? (parseFloat(v) / 100) * (i ? el.offsetHeight : el.offsetWidth) : parseFloat(v)
  ));
  const rad = (-giro * Math.PI) / 180;
  const p = pose(el);
  // aberta: 0 = no monte, 1 = no lugar do leque
  const m = { x: 0, y: 0, r: 0, aberta: 0 };
  m.pintar = () => {
    const falta = 1 - m.aberta;
    const dx = m.x - tx * falta;
    const dy = m.y - ty * falta;
    p.x = dx * Math.cos(rad) - dy * Math.sin(rad);
    p.y = dx * Math.sin(rad) + dy * Math.cos(rad);
    p.r = m.r - giro * falta;
    p.pintar();
  };
  return m;
}

export function embaralhar(versos, { voltas = 2 } = {}) {
  if (!versos.length || reduzido()) return Promise.resolve();
  const leque = versos[0].parentElement;
  const extras = Array.from({ length: CARTAS_EXTRAS }, () => {
    const el = document.createElement('div');
    el.className = 'verso verso--extra';
    el.setAttribute('aria-hidden', 'true');
    el.append(versos[0].querySelector('img').cloneNode());
    leque.prepend(el);
    return el;
  });
  leque.classList.add('is-embaralhando');

  const largura = versos[0].offsetWidth;
  // alterna cartas de verdade e de enfeite: V E V E V E V E V
  let monte = versos.flatMap((v, i) => (extras[i] ? [v, extras[i]] : [v]));
  const estados = new Map(monte.map((el) => [el, posarNoMonte(el)]));
  const altura = (i) => -i * 1.6;   // cada carta um fio acima da outra
  const empilhar = (ordem) => ordem.forEach((el, i) => { el.style.zIndex = String(10 + i); });
  empilhar(monte);
  monte.forEach((el, i) => { const m = estados.get(el); m.y = altura(i); m.pintar(); });

  const tl = gsap.timeline();
  const mover = (el, alvo, quando) => {
    const m = estados.get(el);
    tl.to(m, { ...alvo, onUpdate: m.pintar }, quando);
  };

  let t = 0.22;
  for (let v = 0; v < voltas; v += 1) {
    const corte = Math.ceil(monte.length / 2);
    const metades = [monte.slice(0, corte), monte.slice(corte)];
    // divide o monte
    metades.forEach((metade, k) => {
      const lado = k ? 1 : -1;
      metade.forEach((el, i) => mover(el, {
        x: lado * largura * 0.58, y: altura(i) - (k ? largura * 0.1 : 0), r: lado * (7 + i * 1.6),
        duration: 0.26, ease: 'power2.out',
      }, t + i * 0.012));
    });
    t += 0.33;
    // entrelaça: uma de cada metade
    const nova = [];
    for (let i = 0; i < corte; i += 1) metades.forEach((metade) => { if (metade[i]) nova.push(metade[i]); });
    tl.call(empilhar, [nova], t);
    nova.forEach((el, i) => mover(el, {
      x: 0, y: altura(i), r: 0, duration: 0.2, ease: 'power2.in',
    }, t + i * 0.032));
    t += 0.2 + nova.length * 0.032 + 0.05;
    monte = nova;
  }

  // abre o leque; as de enfeite ficam embaixo e somem
  tl.call(() => {
    extras.forEach((el) => { el.style.zIndex = '0'; });
    versos.forEach((el) => { el.style.removeProperty('z-index'); });
  }, null, t);
  versos.forEach((el, i) => mover(el, {
    x: 0, y: 0, r: 0, aberta: 1, duration: 0.55, ease: 'back.out(1.25)',
  }, t + Math.abs(i - 2) * 0.05));
  extras.forEach((el) => {
    const p = pose(el);
    tl.to(p, { o: 0, duration: 0.12, onUpdate: p.pintar }, t + 0.1);
  });

  return rodar(tl).then(() => {
    monte.forEach((el) => { soltar(el); el.style.removeProperty('z-index'); });
    extras.forEach((el) => el.remove());
    leque.classList.remove('is-embaralhando');
  });
}

export function pararEscolha() {
  boias.forEach((t) => t.kill());
  boias = [];
}

export function selecionar(nova, anterior) {
  [[anterior, { y: 0, s: 1 }], [nova, SUBIDA]].forEach(([el, alvo]) => {
    if (!el) return;
    const p = pose(el);
    if (reduzido()) { Object.assign(p, alvo); p.pintar(); return; }
    gsap.to(p, { ...alvo, duration: 0.35, ease: 'back.out(1.6)', overwrite: 'auto', onUpdate: p.pintar });
  });
}

export function sairEscolha(escolhida, outras = []) {
  if (!escolhida) return Promise.resolve();
  const p = pose(escolhida);
  // um clique rápido pode deixar o tween de selecionar no meio do caminho
  [escolhida, ...outras].forEach((el) => gsap.killTweensOf(pose(el)));
  medida = {
    largura: escolhida.offsetWidth,
    giro: parseFloat(getComputedStyle(escolhida).rotate) || 0,
    escala: p.s,
  };
  const tl = gsap.timeline();
  if (reduzido()) {
    outras.forEach((el) => {
      const q = pose(el);
      tl.to(q, { o: 0, duration: 0.12, onUpdate: q.pintar }, 0);
    });
    return rodar(tl);
  }
  medida.escala = 1.06;
  tl.to(p, { y: -24, s: 1.06, duration: 0.3, ease: 'power2.out', onUpdate: p.pintar }, 0);
  const meio = Number(escolhida.dataset.indice);
  outras.forEach((el, i) => {
    const q = pose(el);
    const d = Number(el.dataset.indice) - meio;
    const lado = Math.sign(d) || 1;
    tl.to(q, {
      x: lado * (90 + Math.abs(d) * 24), y: 150, r: lado * 16, o: 0,
      duration: 0.3, ease: 'power2.in', onUpdate: q.pintar,
    }, i * 0.025);
  });
  return rodar(tl);
}

/* ------------------------------------------------------------------ */
/* Virada                                                              */
/* ------------------------------------------------------------------ */
const textosDe = (raiz) => Array.from(raiz.querySelectorAll('.carta__nome, .carta__frase, .carta__rotulo, .carta__hoje, [data-revelar]'));

function virarSemGiro(carta) {
  carta.classList.add('is-virada');
  const verso = carta.querySelector('.carta__verso');
  if (!verso) return Promise.resolve();
  const capa = verso.cloneNode();
  Object.assign(capa.style, { position: 'absolute', inset: '0', borderRadius: 'var(--raio-carta)', pointerEvents: 'none' });
  carta.append(capa);
  const tl = gsap.timeline().to(capa, { opacity: 0, duration: 0.2 });
  return rodar(tl).then(() => capa.remove());
}

export function virarCarta(carta, { origem = null } = {}) {
  if (!carta) return Promise.resolve();
  document.querySelectorAll('.verso').forEach(soltar);
  const miolo = carta.querySelector('[data-carta-miolo]');
  if (reduzido()) return virarSemGiro(carta);
  if (pulou || !miolo) {
    carta.classList.add('is-virada');
    return Promise.resolve();
  }

  const tela = carta.closest('.tela') || document;
  // esconde o que o bordado e revelarTexto vão trazer depois
  carta.classList.add('is-bordando');
  gsap.set(textosDe(tela), { opacity: 0, y: 12 });

  const sombra = document.createElement('div');
  sombra.setAttribute('aria-hidden', 'true');
  Object.assign(sombra.style, {
    position: 'absolute',
    inset: '2% -6% -6%',
    background: 'radial-gradient(closest-side, rgba(0, 0, 0, 0.7) 55%, rgba(0, 0, 0, 0))',
    pointerEvents: 'none',
  });
  carta.prepend(sombra);

  const fim = carta.getBoundingClientRect();
  let partida = { x: 0, y: 40, scale: 0.7, rotation: 0 };
  if (origem && fim.width) {
    partida = {
      x: origem.left + origem.width / 2 - (fim.left + fim.width / 2),
      y: origem.top + origem.height / 2 - (fim.top + fim.height / 2),
      scale: ((medida?.largura || origem.width) * (medida?.escala || 1)) / fim.width,
      rotation: medida?.giro || 0,
    };
  }

  const titulo = tela.querySelector('.tela__titulo');
  const tl = gsap.timeline()
    .fromTo(carta, partida, { x: 0, y: 0, scale: 1, rotation: 0, duration: 0.42, ease: 'power3.inOut' }, 0)
    .fromTo(miolo, { rotationY: 0, z: 0 }, { rotationY: 180, duration: 0.56, ease: 'power2.inOut' }, 0.28)
    .to(miolo, { z: 70, duration: 0.28, ease: 'sine.out', yoyo: true, repeat: 1 }, 0.28)
    .fromTo(sombra, { scaleX: 0.92, opacity: 0.55 }, { scaleX: 0.22, opacity: 0.85, duration: 0.28, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 0.28);
  if (titulo) tl.fromTo(titulo, { opacity: 0 }, { opacity: 1, duration: 0.3 }, 0.5);

  return rodar(tl).then(() => {
    carta.classList.add('is-virada');
    gsap.set([miolo, carta], { clearProps: 'transform' });
    if (titulo) gsap.set(titulo, { clearProps: 'opacity' });
    sombra.remove();
    if (pulou) carta.classList.remove('is-bordando');
  });
}

/* ------------------------------------------------------------------ */
/* Texto                                                               */
/* ------------------------------------------------------------------ */
export function revelarTexto(tela) {
  if (!tela) return Promise.resolve();
  const textos = textosDe(tela);
  const limpar = () => { gsap.set(textos, { clearProps: 'transform,opacity' }); };
  if (reduzido() || pulou) {
    limpar();
    return Promise.resolve();
  }
  const tl = gsap.timeline().fromTo(
    textos.filter((el) => !el.matches('.carta__nome')),
    { opacity: 0, y: 12 },
    { opacity: 1, y: 0, duration: 0.26, stagger: 0.055, ease: 'power2.out' },
  );
  // o nome em cursiva é "escrito" da esquerda para a direita
  const nome = tela.querySelector('.carta__nome');
  if (nome) {
    tl.set(nome, { opacity: 1, y: 0 }, 0).fromTo(
      nome,
      { clipPath: 'inset(-6% 100% -12% 0%)' },
      { clipPath: 'inset(-6% 0% -12% 0%)', duration: 0.6, ease: 'power1.inOut' },
      0,
    );
  }
  return rodar(tl).then(() => {
    limpar();
    if (nome) gsap.set(nome, { clearProps: 'clipPath' });
  });
}

/* ------------------------------------------------------------------ */
/* Detalhe vivo                                                        */
/* ------------------------------------------------------------------ */
let detalhe = null;                 // { animacao, desfazer }

/** Balanço contínuo: 0 -> +a -> -a -> 0. */
function balanco(el, prop, a, periodo) {
  return gsap.timeline({ repeat: -1, delay: 0.25 })
    .to(el, { [prop]: a, duration: periodo / 4, ease: 'sine.out' })
    .to(el, { [prop]: -a, duration: periodo / 2, ease: 'sine.inOut' })
    .to(el, { [prop]: 0, duration: periodo / 4, ease: 'sine.in' });
}

// cores do pontos.json usadas na onça (o índice é procurado na paleta, não fixado)
const BRANCO_OLHO = '#FFF9EA';
const VERDE_OLHO = '#8CC63F';
const PELO_PALPEBRA = '#FAAA1F';    // âmbar do pelo
const TRACO_PALPEBRA = '#0C332C';   // verde-fundo, risco do olho fechado

/** Pálpebras da onça, bordadas num canvas pequeno por cima dos olhos. */
function palpebras(img) {
  const pontos = ultimosPontos();
  const lista = pontos?.camadas?.['bicho-onca'];
  if (!lista) return null;
  // branco e verde entre as linhas 55 e 64 são os olhos
  const coresDoOlho = [BRANCO_OLHO, VERDE_OLHO].map((cor) => pontos.cores.indexOf(cor));
  const olhos = lista.filter((p) => p[1] >= 55 && p[1] <= 64 && coresDoOlho.includes(p[2]));
  if (!olhos.length) return null;

  const lados = [olhos.filter((p) => p[0] < 54), olhos.filter((p) => p[0] >= 54)].filter((l) => l.length);
  const pelo = criarPonto(PELO_PALPEBRA, 10);
  const traco = criarPonto(TRACO_PALPEBRA, 10);
  const meio = pelo.width / 2;

  // o canvas cobre só a região dos olhos, com folga para o que o ponto passa da célula
  const xs = olhos.map((p) => p[0]);
  const ysOlhos = olhos.map((p) => p[1]);
  const folga = Math.ceil(Math.max(0, meio - 5));
  const x0 = Math.min(...xs) * 10 - folga;
  const y0 = Math.min(...ysOlhos) * 10 - folga;
  const canvas = document.createElement('canvas');
  canvas.width = (Math.max(...xs) + 1) * 10 + folga - x0;
  canvas.height = (Math.max(...ysOlhos) + 1) * 10 + folga - y0;
  canvas.className = 'camada';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    opacity: '0',
    right: 'auto',
    bottom: 'auto',
    left: `${(x0 / 1080) * 100}%`,
    top: `${(y0 / 1920) * 100}%`,
    width: `${(canvas.width / 1080) * 100}%`,
    height: `${(canvas.height / 1920) * 100}%`,
  });
  const g = canvas.getContext('2d');
  g.translate(-x0, -y0);

  lados.forEach((lado) => {
    // preenche o contorno do olho linha a linha, para cobrir também a pupila
    const linhas = new Map();
    lado.forEach(([x, y]) => {
      const l = linhas.get(y) || [x, x];
      linhas.set(y, [Math.min(l[0], x), Math.max(l[1], x)]);
    });
    const ys = Array.from(linhas.keys()).sort((a, b) => a - b);
    const risco = ys[Math.floor(ys.length * 0.6)];
    linhas.forEach(([de, ate], y) => {
      g.fillStyle = TRACO_PALPEBRA;
      g.fillRect(de * 10, y * 10, (ate - de + 1) * 10, 10);
      for (let x = de; x <= ate; x += 1) g.drawImage(y === risco ? traco : pelo, x * 10 + 5 - meio, y * 10 + 5 - meio);
    });
  });
  img.after(canvas);
  return canvas;
}

export function iniciarDetalhe(carta, bicho) {
  limparDetalhe();
  const img = carta?.querySelector('[data-camada="bicho"]');
  if (!img || reduzido() || img.classList.contains('is-erro')) return;
  const restaurar = () => gsap.set(img, { clearProps: 'transform,transformOrigin,clipPath' });
  let animacao = null;
  let extra = null;

  if (bicho === 'arara') {
    gsap.set(img, { transformOrigin: '50% 53.7%' });          // pés no galho
    animacao = balanco(img, 'rotation', 1.6, 4.2);
  } else if (bicho === 'preguica') {
    gsap.set(img, { transformOrigin: '50% 16.7%' });          // pendurada pelo galho
    animacao = balanco(img, 'rotation', 2.2, 5.2);
  } else if (bicho === 'boto') {
    animacao = balanco(img, 'yPercent', 0.9, 3.6);
  } else if (bicho === 'onca') {
    extra = palpebras(img);
    if (!extra) return;
    animacao = gsap.timeline({ repeat: -1, repeatDelay: 2.8, delay: 0.8 })
      .to(extra, { opacity: 1, duration: 0.07 })
      .to(extra, { opacity: 0, duration: 0.1 }, '+=0.11');
  } else if (bicho === 'formiga') {
    // a folha ocupa as linhas 33 a 62: uma cópia recortada treme sozinha
    const corte = `${((630 / 1920) * 100).toFixed(3)}%`;
    extra = img.cloneNode();
    extra.removeAttribute('data-camada');
    gsap.set(img, { clipPath: `inset(${corte} 0 0 0)` });
    gsap.set(extra, { clipPath: `inset(0 0 calc(100% - ${corte}) 0)`, transformOrigin: '56% 32.7%' });
    img.after(extra);
    animacao = gsap.timeline({ repeat: -1, repeatDelay: 1.6, delay: 0.5 })
      .to(extra, { rotation: 1.5, duration: 0.11, ease: 'sine.out' })
      .to(extra, { rotation: -1.2, duration: 0.14, ease: 'sine.inOut' })
      .to(extra, { rotation: 0.9, duration: 0.13, ease: 'sine.inOut' })
      .to(extra, { rotation: -0.5, duration: 0.13, ease: 'sine.inOut' })
      .to(extra, { rotation: 0, duration: 0.16, ease: 'sine.in' });
  }

  if (animacao) {
    detalhe = {
      animacao,
      desfazer() {
        extra?.remove();
        restaurar();
      },
    };
  }
}

function limparDetalhe() {
  if (!detalhe) return;
  detalhe.animacao.kill();
  detalhe.desfazer();
  detalhe = null;
}

export function pararDetalhe() {
  // main.js chama isto ao preparar cada virada: zera o pulo da rodada anterior
  pulou = false;
  limparDetalhe();
  const tela = document.querySelector('#tela-carta');
  if (tela) gsap.set(textosDe(tela), { clearProps: 'transform,opacity' });
}
