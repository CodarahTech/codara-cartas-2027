/**
 * Baralho da Floresta: dados das cinco cartas.
 * Textos aprovados: não editar sem combinar antes.
 *
 * Cada carta:
 *   id        identificador usado no DOM (data-bicho) e nas chaves de pontos.json (bicho-<id>)
 *   nome      nome do bicho como aparece no texto
 *   artigo    'a' ou 'o' (usado em "você tirou a Preguiça!")
 *   frase     frase principal da carta
 *   paraHoje  texto do bloco "Para hoje"
 *   apoio     texto de apoio da tela 3, fora da carta
 *   img       caminhos das camadas (pasta public/, servidos na raiz)
 */

const IMG = '/img/';

function camadas(id) {
  return {
    fundo: `${IMG}fundo-${id}.webp`,       // 1080 x 1920
    fundo540: `${IMG}fundo-${id}-540.webp`, // 540 x 960, usar no celular
    bicho: `${IMG}bicho-${id}.webp`,       // 1080 x 1920, transparente
    titulo: `${IMG}titulo-${id}.webp`,     // nome bordado, largura natural sobre 1080
    story: `${IMG}story-${id}.jpg`,        // 1080 x 1920, imagem pronta para compartilhar
  };
}

/** Camadas comuns a todas as cartas (1080 x 1920, empilhadas). */
export const CAMADAS_COMUNS = {
  moldura: `${IMG}moldura.webp`,
  chaveEsq: `${IMG}chave-esq.webp`,
  chaveDir: `${IMG}chave-dir.webp`,
  verso: `${IMG}verso.webp`,            // verso pronto da carta (720 x 1280)
  logo: `${IMG}logo-branca.png`,
  fundoPagina: `${IMG}fundo-verso.webp`,
  fundoPagina540: `${IMG}fundo-verso-540.webp`,
};

/** Largura natural de cada título, em pixels sobre a carta de 1080. */
export const LARGURA_TITULO = {
  arara: 709,
  onca: 500,
  preguica: 759,
  boto: 590,
  formiga: 758,
};

export const CARTAS = [
  {
    id: 'arara',
    nome: 'Arara',
    artigo: 'a',
    frase: 'Sua luz não precisa pedir licença.',
    paraHoje: 'Diga em voz alta algo que você anda guardando.',
    apoio: 'Tem algo bonito em você querendo aparecer. Deixa.',
    img: camadas('arara'),
  },
  {
    id: 'onca',
    nome: 'Onça',
    artigo: 'a',
    frase: 'Coragem também pode ser calma.',
    paraHoje: 'Diga um não sem pedir desculpa.',
    apoio: 'Sua força aparece mesmo quando você não ruge.',
    img: camadas('onca'),
  },
  {
    id: 'preguica',
    nome: 'Preguiça',
    artigo: 'a',
    frase: 'Pausar também é um jeito de seguir.',
    paraHoje: 'Deixe uma coisa para amanhã, sem culpa.',
    apoio: 'Você não precisa dar conta de tudo hoje. Descansar também faz parte do caminho.',
    img: camadas('preguica'),
  },
  {
    id: 'boto',
    nome: 'Boto',
    artigo: 'o',
    frase: 'Nem tudo que você sente precisa de explicação.',
    paraHoje: 'Escute aquela intuição que insiste em voltar.',
    apoio: 'Algumas respostas chegam antes das palavras.',
    img: camadas('boto'),
  },
  {
    id: 'formiga',
    nome: 'Formiga',
    artigo: 'a',
    frase: 'O que é seu está crescendo em silêncio.',
    paraHoje: 'Dê um passo pequeno no que importa para você.',
    apoio: 'Ninguém vê a raiz crescendo, e ela cresce mesmo assim.',
    img: camadas('formiga'),
  },
];

/** "a Preguiça", "o Boto". */
export function comArtigo(carta) {
  return `${carta.artigo} ${carta.nome}`;
}

export function cartaPorId(id) {
  return CARTAS.find((c) => c.id === id) || null;
}
