// =====================================================================
// interfaz.js — Lo que se ve en la página
//
// Basado en el script.js original, con los mismos nombres.
//
// Usa cosas de OTROS archivos (solo cuando se ejecutan las funciones):
//   - api.js: cartasRestantes
//   - juego.js: saldo, apuesta, enRonda, rondaTerminada, ocupado,
//     crupierOculta, manoJugador, manoCrupier, historial,
//     calcularMano, valorCarta, esBlackjack, describirMano,
//     leerGuardado, escribirGuardado, CLAVE_TEMA
// =====================================================================

// ================== ELEMENTOS DEL HTML ==================
const saldoOut = document.getElementById('saldo');
const apuestaOut = document.getElementById('apuesta-actual');
const cartasRestantesOut = document.getElementById('cartas-restantes');
const estadoOut = document.getElementById('estado-ronda');
const formularioApuesta = document.getElementById('formulario-apuesta');
const inputApuesta = document.getElementById('cantidad-apuesta');
const puntosCrupierOut = document.getElementById('puntos-crupier');
const puntosJugadorOut = document.getElementById('puntos-jugador');
const tipoManoOut = document.getElementById('tipo-mano');
const listaCrupier = document.getElementById('cartas-crupier');
const listaJugador = document.getElementById('cartas-jugador');
const sugerenciaP = document.getElementById('sugerencia');
const probabilidadOut = document.getElementById('probabilidad-crupier');
const mensajeResultado = document.getElementById('mensaje-resultado');
const mensajeError = document.getElementById('mensaje-error');
const filasHistorial = document.getElementById('filas-historial');

const botonIniciar = document.getElementById('boton-iniciar');
const botonPedir = document.getElementById('boton-pedir');
const botonPlantarse = document.getElementById('boton-plantarse');
const botonDoblar = document.getElementById('boton-doblar');
const botonSugerencia = document.getElementById('boton-sugerencia');
const botonProbabilidad = document.getElementById('boton-probabilidad');
const botonNuevaRonda = document.getElementById('boton-nueva-ronda');
const botonTema = document.getElementById('theme-toggle'); // puede no existir en el HTML

// ================== MENSAJES ==================
const mostrarError = (texto) => {
    mensajeError.textContent = texto;
    mensajeError.hidden = false;
};

const ocultarError = () => {
    mensajeError.hidden = true;
    mensajeError.textContent = '';
};

// tipo puede ser 'win', 'lose', 'push' o nada (usa los estilos del CSS)
const mostrarResultado = (texto, tipo = '') => {
    mensajeResultado.textContent = texto;
    mensajeResultado.className = 'resultado__message' + (tipo ? ` resultado__message--${tipo}` : '');
};

const mostrarEstado = (texto) => {
    estadoOut.textContent = texto;
};

// ================== MOSTRAR CARTAS ==================
const NOMBRES_ALT = { A: 'As', J: 'Jota', Q: 'Reina', K: 'Rey' };
const NOMBRES_PALO = { '♠': 'picas', '♥': 'corazones', '♦': 'diamantes', '♣': 'tréboles' };

// Nombre completo de la carta para el texto alternativo, por ejemplo "As de picas"
const nombreCarta = (carta) => {
    return `${NOMBRES_ALT[carta.valor] ?? carta.valor} de ${NOMBRES_PALO[carta.palo] ?? carta.palo}`;
};

const crearElementoCarta = (carta) => {
    const li = document.createElement('li');
    li.className = 'mano__card';
    if (carta.imagen) {
        const img = document.createElement('img');
        img.className = 'mano__image';
        img.src = carta.imagen;
        img.alt = nombreCarta(carta);
        img.width = 80;
        // Si la imagen no carga, se muestra el texto de la carta
        img.addEventListener('error', () => {
            li.textContent = `${carta.valor} ${carta.palo}`;
        });
        li.appendChild(img);
    } else {
        li.textContent = `${carta.valor} ${carta.palo}`;
    }
    return li;
};

const mostrarMano = (lista, mano, ocultarSegunda = false) => {
    // Las cartas que ya estaban no repiten la animación, solo las nuevas
    const yaMostradas = Number(lista.dataset.cartas || 0);
    lista.innerHTML = '';

    if (mano.length === 0) {
        const vacio = document.createElement('li');
        vacio.className = 'mano__card mano__card--placeholder';
        vacio.textContent = 'Esperando el reparto.';
        lista.appendChild(vacio);
    }

    mano.forEach((carta, indice) => {
        let li;
        if (ocultarSegunda && indice === 1) {
            li = document.createElement('li');
            li.className = 'mano__card mano__card--hidden';
            li.textContent = 'Carta oculta';
        } else {
            li = crearElementoCarta(carta);
        }
        if (indice < yaMostradas) li.style.animation = 'none';
        lista.appendChild(li);
    });
    lista.dataset.cartas = mano.length;
};

// ================== ACTUALIZAR LA PANTALLA ==================
const actualizarPantalla = () => {
    saldoOut.textContent = saldo;
    apuestaOut.textContent = apuesta;
    cartasRestantesOut.textContent = manoJugador.length > 0 ? cartasRestantes : '—';
    if (saldo >= 10) inputApuesta.max = saldo;

    mostrarMano(listaJugador, manoJugador);
    mostrarMano(listaCrupier, manoCrupier, crupierOculta);

    puntosJugadorOut.textContent = manoJugador.length > 0 ? calcularMano(manoJugador).total : '—';
    tipoManoOut.textContent = describirMano(manoJugador);

    if (manoCrupier.length === 0) {
        puntosCrupierOut.textContent = '—';
    } else if (crupierOculta) {
        puntosCrupierOut.textContent = valorCarta(manoCrupier[0]); // solo la carta visible
    } else {
        puntosCrupierOut.textContent = calcularMano(manoCrupier).total;
    }
};

const actualizarBotones = () => {
    const puedeActuar = enRonda && !ocupado;
    botonIniciar.disabled = enRonda || rondaTerminada || ocupado;
    botonPedir.disabled = !puedeActuar;
    botonPlantarse.disabled = !puedeActuar;
    botonDoblar.disabled = !(puedeActuar && manoJugador.length === 2 && saldo >= apuesta);
    botonSugerencia.disabled = !puedeActuar;
    botonProbabilidad.disabled = !puedeActuar;
    botonNuevaRonda.disabled = !rondaTerminada || ocupado;
    inputApuesta.disabled = enRonda || rondaTerminada;
};

const leerApuesta = () => Number(inputApuesta.value);

// ================== HISTORIAL ==================
const agregarFilaHistorial = (registro) => {
    // Quita la fila "Todavía no hay rondas registradas"
    const vacia = filasHistorial.querySelector('.historial__row--empty');
    if (vacia) vacia.remove();

    const fila = document.createElement('tr');
    fila.className = 'historial__row';
    const datos = [
        registro.ronda, registro.apuesta, registro.puntosJugador,
        registro.puntosCrupier, registro.resultado, registro.saldo
    ];
    datos.forEach((dato) => {
        const celda = document.createElement('td');
        celda.className = 'historial__cell';
        celda.textContent = dato;
        fila.appendChild(celda);
    });
    filasHistorial.appendChild(fila);
};

// ================== TEMA CLARO / OSCURO ==================
const aplicarTema = (tema) => {
    document.documentElement.setAttribute('data-theme', tema);
    if (botonTema) {
        botonTema.textContent = tema === 'dark' ? '☀️' : '🌙';
        botonTema.setAttribute('aria-label', tema === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro');
    }
};

const cambiarTema = () => {
    const nuevo = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    aplicarTema(nuevo);
    escribirGuardado(CLAVE_TEMA, nuevo);
};

// Al abrir la página se usa el tema que el usuario eligió la última vez
const iniciarTema = () => {
    aplicarTema(leerGuardado(CLAVE_TEMA) === 'dark' ? 'dark' : 'light');
};
