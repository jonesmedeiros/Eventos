export const $ = (id) => document.getElementById(id);

export function criar(tag, props = {}, ...filhos) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...filhos);
  return el;
}

export const limitar = (v, min, max) => Math.min(max, Math.max(min, v));

let fimAviso;
export function avisar(texto, ms = 4000) {
  const el = $('aviso');
  el.textContent = texto;
  // popover fica acima dos <dialog>; reabrir o traz de volta ao topo
  if (el.matches(':popover-open')) el.hidePopover();
  el.showPopover();
  clearTimeout(fimAviso);
  fimAviso = setTimeout(() => el.hidePopover(), ms);
}

// Mantém a tela acesa; devolve a função que libera.
export function manterTelaAcesa() {
  let trava;
  let ativo = true;
  const pedir = async () => {
    if (!ativo || document.hidden) return;
    try {
      trava = await navigator.wakeLock?.request('screen');
      if (!ativo) trava?.release();
    } catch { /* sem suporte ou bateria baixa: segue sem a trava */ }
  };
  document.addEventListener('visibilitychange', pedir);
  pedir();
  return () => {
    ativo = false;
    document.removeEventListener('visibilitychange', pedir);
    trava?.release();
  };
}
