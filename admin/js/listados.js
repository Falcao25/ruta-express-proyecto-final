import { el } from '../../shared/utils.js';

export const textoBusqueda = texto => String(texto ?? '').normalize('NFD')
  .replace(/\p{M}/gu, '').trim().toLocaleLowerCase('es-PE');
export const coincideBusqueda = (texto, consulta) => {
  const normalizado = textoBusqueda(texto);
  return consulta.split(/\s+/).every(termino => normalizado.includes(termino));
};

export const etiquetaEstado = (texto, tono = 'neutral') =>
  el('span', { className: `state-chip state-chip--${tono}`, text: texto });

// Evita reemplazar controles enfocados o perder el desplazamiento por cada actualización.
export function actualizarTabla(contenedor, contenido) {
  if (!contenido.hasAttribute('tabindex')) contenido.tabIndex = -1;
  if (contenedor.firstElementChild?.isEqualNode(contenido)) return;
  const desplazamiento = contenedor.firstElementChild?.scrollLeft || 0;
  const enfocado = document.activeElement;
  const teniaFoco = contenedor.contains(enfocado);
  const clave = teniaFoco ? enfocado.dataset?.foco : '';
  contenedor.replaceChildren(contenido);
  contenido.scrollLeft = desplazamiento;
  if (teniaFoco) {
    const equivalente = clave && [...contenido.querySelectorAll('[data-foco]')].find(control => control.dataset.foco === clave);
    (equivalente || contenido).focus({ preventScroll: true });
  }
}

export function crearPaginador(contenedor, tabla, nombre, render) {
  const limite = 12;
  let pagina = 0;
  let cantidadPaginas = 1;
  const indicador = el('span', { className: 'muted small', role: 'status' });
  const cambiarPagina = avance => {
    pagina = Math.max(0, Math.min(pagina + avance, cantidadPaginas - 1));
    render();
    tabla.firstElementChild?.focus();
  };
  const anterior = el('button', {
    type: 'button', className: 'btn btn--secondary', onclick: () => cambiarPagina(-1),
  }, 'Anterior');
  const siguiente = el('button', {
    type: 'button', className: 'btn btn--secondary', onclick: () => cambiarPagina(1),
  }, 'Siguiente');
  contenedor.setAttribute('aria-label', `Páginas de ${nombre}`);
  contenedor.append(anterior, indicador, siguiente);

  return {
    reiniciar() { pagina = 0; },
    mostrar(filas, conteo) {
      cantidadPaginas = Math.max(1, Math.ceil(filas.length / limite));
      pagina = Math.min(pagina, cantidadPaginas - 1);
      const inicio = pagina * limite;
      const fin = Math.min(inicio + limite, filas.length);
      const resumen = filas.length ? `Mostrando ${inicio + 1}–${fin} de ${filas.length}` : '0 resultados';
      if (conteo.textContent !== resumen) conteo.textContent = resumen;
      contenedor.hidden = cantidadPaginas === 1;
      anterior.disabled = pagina === 0;
      siguiente.disabled = pagina === cantidadPaginas - 1;
      const paginaActual = `Página ${pagina + 1} de ${cantidadPaginas}`;
      if (indicador.textContent !== paginaActual) indicador.textContent = paginaActual;
      return filas.slice(inicio, fin);
    },
  };
}
