/**
 * bordado.js: bordado ao vivo, ponto a ponto, num canvas.
 *
 * Ordem: chaves (abrindo para os lados), moldura a partir do topo, bicho.
 * Cada ponto é um X que chega um pouco maior e assenta (estalo de escala).
 *
 * Desempenho: as posições ficam em vetores tipados já ordenados pelo instante de
 * entrada. Os pontos assentados vão para um canvas de apoio (uma vez só cada um);
 * a cada quadro o canvas visível recebe o apoio e os poucos pontos em movimento.
 */

const CHAVES = [0, 0.6];       // [início, fim] em segundos
const MOLDURA = [0.4, 1.4];
const BICHO = [1.15, 2.08];
const ESTALO = 0.14;           // duração do assentar de cada ponto
const TROCA_MS = 150;          // passagem do canvas para a imagem pronta
const DPR_MAX = 2;
const CAMADAS = '[data-camada="moldura"], [data-camada="chave-esq"], [data-camada="chave-dir"], [data-camada="bicho"]';

let dados = null;              // último pontos.json recebido
let atual = null;              // bordado em curso
let puloPendente = false;      // toque dado antes de o bordado começar
let apoio = null;              // canvas de apoio, reaproveitado

const reduzido = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** motion.js usa os pontos para a piscada da onça. */
export function ultimosPontos() {
  return dados;
}

/** Desenha um X (com a sombra da linha) num canvas pequeno, uma vez por cor. */
export function criarPonto(cor, celula) {
  const lado = Math.ceil(celula * 1.6);
  const c = document.createElement('canvas');
  c.width = lado;
  c.height = lado;
  const g = c.getContext('2d');
  const m = lado / 2;
  const r = celula * 0.4;
  g.lineCap = 'round';
  g.lineWidth = celula * 0.36;
  const xis = (dx, dy) => {
    g.beginPath();
    g.moveTo(m - r + dx, m - r + dy);
    g.lineTo(m + r + dx, m + r + dy);
    g.moveTo(m + r + dx, m - r + dy);
    g.lineTo(m - r + dx, m + r + dy);
    g.stroke();
  };
  g.strokeStyle = 'rgba(3, 30, 24, 0.5)';
  xis(celula * 0.08, celula * 0.14);
  g.strokeStyle = cor;
  xis(0, 0);
  // o fio de cima pega um pouco de luz
  g.lineWidth = celula * 0.1;
  g.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  g.beginPath();
  g.moveTo(m + r * 0.7, m - r * 0.8);
  g.lineTo(m - r * 0.8, m + r * 0.7);
  g.stroke();
  return c;
}

/** Ordena os pontos de cada etapa e dá a cada um o seu instante de entrada. */
function montarPlano(pontos, bicho, celula) {
  const camadas = pontos && pontos.camadas;
  if (!camadas || !Array.isArray(pontos.cores) || !camadas.moldura || !camadas[`bicho-${bicho}`]) return null;
  const meio = pontos.grade[0] / 2;
  const lista = [];

  const etapa = (origem, [de, ate], ordem) => {
    const ordenados = origem.slice().sort(ordem);
    const passo = (ate - de) / Math.max(1, ordenados.length - 1);
    ordenados.forEach((p, i) => lista.push([de + i * passo, p]));
  };

  // chaves: do centro para fora, as duas ao mesmo tempo
  const paraFora = (a, b) => Math.abs(a[0] + 0.5 - meio) - Math.abs(b[0] + 0.5 - meio) || a[1] - b[1];
  etapa(camadas['chave-esq'] || [], CHAVES, paraFora);
  etapa(camadas['chave-dir'] || [], CHAVES, paraFora);
  // moldura: desce a partir do topo, saindo do meio
  etapa(camadas.moldura, MOLDURA, (a, b) => a[1] - b[1] || paraFora(a, b));
  // bicho: faixas de três linhas, em vai e vem, como quem borda à mão
  etapa(camadas[`bicho-${bicho}`], BICHO, (a, b) => {
    const fa = Math.floor(a[1] / 3);
    const fb = Math.floor(b[1] / 3);
    return fa - fb || (fa % 2 ? b[0] - a[0] : a[0] - b[0]) || a[1] - b[1];
  });

  lista.sort((a, b) => a[0] - b[0]);
  const n = lista.length;
  const plano = { n, t: new Float32Array(n), x: new Float32Array(n), y: new Float32Array(n), cor: new Uint8Array(n) };
  for (let i = 0; i < n; i += 1) {
    const [t, p] = lista[i];
    plano.t[i] = t;
    plano.x[i] = (p[0] + 0.5) * celula;
    plano.y[i] = (p[1] + 0.5) * celula;
    plano.cor[i] = p[2];
  }
  return plano;
}

function apagar(canvas) {
  const ctx = canvas && canvas.getContext('2d');
  if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
}

/** Sem dados de pontos: as camadas prontas entram com um esmaecer curto. */
function aparecerPronta(carta) {
  if (!carta.classList.contains('is-bordando')) return;
  carta.classList.remove('is-bordando');
  carta.querySelectorAll(CAMADAS).forEach((el) => el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' }));
}

/**
 * @param {{ carta: HTMLElement, canvas: HTMLCanvasElement, pontos: object|null, bicho: string }} opcoes
 * @returns {Promise<void>} nunca rejeita
 */
export function bordar({ carta, canvas, pontos, bicho } = {}) {
  if (pontos) dados = pontos;
  if (!carta || !canvas) return Promise.resolve();
  if (atual) atual.terminar(true);

  return new Promise((resolve) => {
    let quadro = 0;
    let guarda = 0;
    let fim = false;
    let troca = null;

    const concluir = () => {
      if (fim) return;
      fim = true;
      cancelAnimationFrame(quadro);
      clearTimeout(guarda);
      if (troca) troca.cancel();
      carta.classList.remove('is-bordando');
      canvas.style.removeProperty('opacity');
      apagar(canvas);
      atual = null;
      resolve();
    };

    try {
      if (reduzido() || puloPendente) { concluir(); return; }

      const largura = Math.round(Math.min(1080, (carta.clientWidth || 360) * Math.min(window.devicePixelRatio || 1, DPR_MAX)));
      const celula = largura / (pontos?.grade?.[0] || 108);
      const plano = montarPlano(pontos, bicho, celula);
      const ctx = canvas.getContext('2d');
      if (!plano || !ctx) {
        aparecerPronta(carta);
        concluir();
        return;
      }

      canvas.width = largura;
      canvas.height = Math.round((largura * 16) / 9);
      apoio = apoio || document.createElement('canvas');
      apoio.width = canvas.width;
      apoio.height = canvas.height;
      const fixo = apoio.getContext('2d');
      const selos = pontos.cores.map((cor) => criarPonto(cor, celula));
      const lado = selos[0].width;
      const metade = lado / 2;

      carta.classList.add('is-bordando');

      let assentados = 0;
      let entraram = 0;
      let inicio = 0;

      // termina o desenho e passa para a imagem pronta sem salto
      const passarParaImagem = () => {
        cancelAnimationFrame(quadro);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(apoio, 0, 0);
        canvas.style.opacity = '1';
        carta.classList.remove('is-bordando');     // imagens prontas por baixo do canvas
        if (!canvas.animate) { concluir(); return; }
        troca = canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: TROCA_MS, easing: 'linear', fill: 'forwards' });
        troca.onfinish = concluir;
      };

      const desenhar = (agora) => {
        if (!inicio) inicio = agora;
        const t = (agora - inicio) / 1000;
        while (entraram < plano.n && plano.t[entraram] <= t) entraram += 1;
        while (assentados < entraram && t - plano.t[assentados] >= ESTALO) {
          fixo.drawImage(selos[plano.cor[assentados]], plano.x[assentados] - metade, plano.y[assentados] - metade);
          assentados += 1;
        }
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(apoio, 0, 0);
        for (let i = assentados; i < entraram; i += 1) {
          const falta = 1 - (t - plano.t[i]) / ESTALO;
          const tam = lado * (1 + 0.8 * falta * falta);
          ctx.drawImage(selos[plano.cor[i]], plano.x[i] - tam / 2, plano.y[i] - tam / 2, tam, tam);
        }
        if (assentados >= plano.n) passarParaImagem();
        else quadro = requestAnimationFrame(desenhar);
      };

      atual = { terminar: concluir };
      quadro = requestAnimationFrame(desenhar);
      // se os quadros pararem (aba escondida), o fluxo não fica preso
      guarda = setTimeout(concluir, (BICHO[1] + ESTALO) * 1000 + TROCA_MS + 80);
    } catch {
      concluir();
    }
  });
}

/** Termina o bordado em curso (ou o que ainda vai começar nesta virada). */
export function pular() {
  puloPendente = true;
  if (atual) atual.terminar(true);
}

/** Limpa o canvas e remove .is-bordando (main.js chama antes de cada virada e ao sair da tela 3). */
export function limpar(carta, canvas) {
  if (atual) atual.terminar(true);
  puloPendente = false;
  if (carta) carta.classList.remove('is-bordando');
  apagar(canvas);
}
