/**
 * compartilhar.js: postar no story, mandar para um amigo, baixar a imagem.
 * 
 *
 * - As três ações devolvem Promise<Resultado> e NUNCA rejeitam.
 *   Resultado: { resultado: 'compartilhado' | 'baixado' | 'cancelado' | 'erro', mensagem: string }
 *   main.js escreve `mensagem` em #compartilhar-status (role=status). Mensagem vazia = nada.
 * - Story e amigo: navigator.share com o arquivo story-<id>.jpg quando navigator.canShare
 *   aceitar o arquivo. Sem suporte (ou se o navegador recusar): baixa e avisa o próximo passo.
 * - Cancelar a folha de compartilhar (AbortError) não mostra erro.
 * - navigator.share precisa acontecer logo após o toque (o Safari é rígido). Por isso o
 *   arquivo é preparado ao abrir a tela 4 (preparar) e, no clique, já está em memória.
 */

/**
 * @typedef {{ id: string, nome: string, artigo: string, img: { story: string } }} Carta
 * @typedef {{ resultado: 'compartilhado'|'baixado'|'cancelado'|'aguardando'|'erro', mensagem: string }} Resultado
 * @typedef {{ avisar?: (texto: string) => void }} Opcoes
 */

export const AJUDA_STORY = 'Escolha o Instagram na lista.';

const MSG = {
  compartilhado: 'Carta compartilhada.',
  storyBaixado: 'Imagem baixada. Abra o Instagram, crie um story e escolha a imagem na galeria.',
  amigoBaixado: 'Imagem baixada. Agora é só mandar para quem você quiser pelo app de mensagens.',
  baixado: 'Imagem baixada. Ela fica na galeria ou na pasta de downloads.',
  erro: 'Não deu para baixar a imagem agora. Tente de novo.',
  preparando: 'Preparando a imagem. Toque de novo em um instante.',
};

/** "Tirei a Preguiça no Baralho da Floresta. Qual é a sua?" */
export function textoCompartilhar(carta) {
  return `Tirei ${carta.artigo} ${carta.nome} no Baralho da Floresta. Qual é a sua?`;
}

/** Endereço da página a compartilhar (sem hash nem busca). */
export function enderecoPagina() {
  return `${window.location.origin}${window.location.pathname}`;
}

function nomeArquivo(carta) {
  return `baralho-da-floresta-${carta.id}.jpg`;
}

/* ------------------------------------------------------------------ */
/* Arquivo do story em memória                                         */
/* ------------------------------------------------------------------ */
const arquivos = new Map();   // id -> { promessa: Promise<File|null>, arquivo: File|null }
const falharam = new Set();   // ids cujo story não pôde ser baixado como arquivo

/**
 * Começa a baixar o story da carta como File (main.js chama ao abrir a tela 4).
 * Nunca rejeita: em falha, guarda null e as ações caem no download por link.
 * @param {Carta} carta
 * @returns {Promise<File|null>}
 */
export function preparar(carta) {
  if (!carta) return Promise.resolve(null);
  const salvo = arquivos.get(carta.id);
  if (salvo) return salvo.promessa;
  const item = { arquivo: null, promessa: null };
  const falhou = () => { arquivos.delete(carta.id); falharam.add(carta.id); return null; };
  falharam.delete(carta.id);
  item.promessa = fetch(carta.img.story)
    .then((r) => (r.ok ? r.blob() : null))
    .then((blob) => {
      if (!blob) return falhou();
      item.arquivo = new File([blob], nomeArquivo(carta), { type: blob.type || 'image/jpeg' });
      return item.arquivo;
    })
    .catch(falhou);
  arquivos.set(carta.id, item);
  return item.promessa;
}

/** O arquivo já em memória, lido de forma síncrona (null se ainda não chegou). */
function arquivoPronto(carta) {
  const salvo = arquivos.get(carta.id);
  return (salvo && salvo.arquivo) || null;
}

function temShare() {
  return typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
}

function podeCompartilhar(arquivo) {
  if (!arquivo || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
  try { return navigator.canShare({ files: [arquivo] }); } catch { return false; }
}

/* ------------------------------------------------------------------ */
/* Download                                                            */
/* ------------------------------------------------------------------ */
function clicarLink(href, nome) {
  const a = document.createElement('a');
  a.href = href;
  a.download = nome;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Baixa o story: usa o arquivo em memória se houver, senão o próprio endereço da imagem. */
async function baixar(carta) {
  try {
    const salvo = arquivos.get(carta.id);
    const arquivo = salvo && salvo.arquivo;
    if (arquivo && typeof URL.createObjectURL === 'function') {
      const url = URL.createObjectURL(arquivo);
      clicarLink(url, nomeArquivo(carta));
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } else {
      clicarLink(carta.img.story, nomeArquivo(carta));
    }
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Ações                                                               */
/* ------------------------------------------------------------------ */
/**
 * Abre a folha de compartilhar com o arquivo; sem suporte, baixa.
 *
 * IMPORTANTE: não há nenhum await antes de navigator.share. Chamada dentro do clique,
 * a função roda de forma síncrona até o share, então a ativação do gesto (exigida pelo
 * Safari) continua valendo. Se o arquivo ainda não chegou, não espera dentro do gesto:
 * pede um novo toque (ou baixa, quando não há share).
 *
 * @param {Carta} carta
 * @param {string} msgBaixado mensagem do fallback
 * @param {string} [ajuda] texto mostrado antes de abrir a folha
 * @param {Opcoes} [opcoes]
 * @returns {Promise<Resultado>}
 */
function compartilharOuBaixar(carta, msgBaixado, ajuda, opcoes = {}) {
  const avisar = typeof opcoes.avisar === 'function' ? opcoes.avisar : () => {};
  if (!carta) return Promise.resolve({ resultado: 'erro', mensagem: MSG.erro });

  const baixarComo = (msg) => baixar(carta).then((ok) => (ok
    ? { resultado: 'baixado', mensagem: msg }
    : { resultado: 'erro', mensagem: MSG.erro }));

  // sem share no navegador: baixa direto
  if (!temShare()) return baixarComo(msgBaixado);

  const arquivo = arquivoPronto(carta);
  if (!arquivo) {
    // o story não pôde virar arquivo: baixa pelo endereço da imagem
    if (falharam.has(carta.id)) return baixarComo(msgBaixado);
    // ainda baixando (ou nem começou): não espera dentro do gesto
    preparar(carta);
    return Promise.resolve({ resultado: 'aguardando', mensagem: MSG.preparando });
  }

  if (!podeCompartilhar(arquivo)) return baixarComo(msgBaixado);

  if (ajuda) avisar(ajuda);
  let pedido;
  try {
    // síncrono: nenhum await antes desta linha
    pedido = navigator.share({
      files: [arquivo],
      title: 'Baralho da Floresta',
      text: `${textoCompartilhar(carta)} ${enderecoPagina()}`,
    });
  } catch (erro) {
    pedido = Promise.reject(erro);
  }
  return Promise.resolve(pedido).then(
    () => ({ resultado: 'compartilhado', mensagem: MSG.compartilhado }),
    (erro) => {
      // a pessoa fechou a folha: sem erro na tela
      if (erro && erro.name === 'AbortError') return { resultado: 'cancelado', mensagem: '' };
      // outro motivo (permissão, tipo de arquivo): cai no download
      return baixarComo(msgBaixado);
    },
  );
}

/**
 * @param {Carta} carta
 * @param {Opcoes} [opcoes]  avisar(texto): main.js mostra o texto de ajuda antes da folha abrir
 * @returns {Promise<Resultado>}
 */
export function postarNoStory(carta, opcoes) {
  return compartilharOuBaixar(carta, MSG.storyBaixado, AJUDA_STORY, opcoes);
}

/**
 * @param {Carta} carta
 * @param {Opcoes} [opcoes]
 * @returns {Promise<Resultado>}
 */
export function mandarParaAmigo(carta, opcoes) {
  return compartilharOuBaixar(carta, MSG.amigoBaixado, '', opcoes);
}

/**
 * @param {Carta} carta
 * @returns {Promise<Resultado>}
 */
export async function baixarImagem(carta) {
  if (!carta) return { resultado: 'erro', mensagem: MSG.erro };
  const ok = await baixar(carta);
  return ok ? { resultado: 'baixado', mensagem: MSG.baixado } : { resultado: 'erro', mensagem: MSG.erro };
}
