// =====================================================================
// juego.js — Reglas del blackjack, estado guardado y eventos
//
// Es el último archivo que se carga: al final arranca el juego.
//
// Usa cosas de OTROS archivos:
//   - api.js: prepararMazo, sacarCartas, sacarCarta,
//     consultarSugerencia, consultarProbabilidad
//   - interfaz.js: todo lo que se ve (actualizarPantalla, mostrarError, ...)
// =====================================================================

// ================== ESTADO DEL JUEGO ==================
const SALDO_INICIAL = 1000;
const APUESTA_MINIMA = 10;

let saldo = SALDO_INICIAL;
let apuesta = 0;
let numeroRonda = 0;
let enRonda = false;        // true mientras se juega una ronda
let rondaTerminada = false; // true cuando la ronda acabó y falta pulsar "Nueva ronda"
let ocupado = false;        // true mientras se espera una respuesta (evita doble clic)
let crupierOculta = true;   // la segunda carta del crupier está boca abajo
let manoJugador = [];
let manoCrupier = [];
let historial = [];

// ================== ESTADO GUARDADO (localStorage) ==================
const CLAVE_SALDO = 'blackjack_saldo';
const CLAVE_HISTORIAL = 'blackjack_historial';
const CLAVE_TEMA = 'blackjack_tema';

const leerGuardado = (clave) => {
    try {
        return localStorage.getItem(clave);
    } catch (error) {
        return null;
    }
};

const escribirGuardado = (clave, valor) => {
    try {
        localStorage.setItem(clave, valor);
    } catch (error) {
        console.warn('No se pudo guardar', clave, error);
    }
};

// Se guarda al terminar cada ronda
const guardarEstado = () => {
    escribirGuardado(CLAVE_SALDO, String(saldo));
    escribirGuardado(CLAVE_HISTORIAL, JSON.stringify(historial));
};

// Se lee al abrir la página
const cargarEstado = () => {
    const saldoGuardado = leerGuardado(CLAVE_SALDO);
    if (saldoGuardado !== null && Number.isFinite(Number(saldoGuardado))) {
        saldo = Number(saldoGuardado);
    }
    if (saldo < APUESTA_MINIMA) saldo = SALDO_INICIAL; // sin fichas: se reinicia

    try {
        const guardado = JSON.parse(leerGuardado(CLAVE_HISTORIAL) ?? '[]');
        if (Array.isArray(guardado)) historial = guardado;
    } catch (error) {
        historial = [];
    }
    numeroRonda = historial.length;
};

// ================== PUNTOS DE LAS MANOS ==================
const valorCarta = (carta) => {
    if (carta.valor === 'A') return 11;
    if (['J', 'Q', 'K'].includes(carta.valor)) return 10;
    return Number(carta.valor);
};

// Suma la mano; los ases valen 11 y bajan a 1 si la mano se pasa de 21
const calcularMano = (mano) => {
    let total = 0;
    let ases = 0;
    mano.forEach((carta) => {
        total += valorCarta(carta);
        if (carta.valor === 'A') ases++;
    });
    while (total > 21 && ases > 0) {
        total -= 10;
        ases--;
    }
    return { total, blanda: ases > 0 }; // blanda = todavía hay un as contando 11
};

const esBlackjack = (mano) => mano.length === 2 && calcularMano(mano).total === 21;

const describirMano = (mano) => {
    if (mano.length === 0) return '—';
    if (esBlackjack(mano)) return 'Blackjack natural';
    const { total, blanda } = calcularMano(mano);
    if (total > 21) return 'Pasada de 21';
    return blanda ? 'Suave (el as vale 11)' : 'Dura';
};

// ================== FLUJO DE LA RONDA ==================
const iniciarRonda = async () => {
    ocultarError();
    const valor = leerApuesta();
    if (!Number.isInteger(valor) || valor < APUESTA_MINIMA || valor % 10 !== 0) {
        mostrarError('La apuesta debe ser un múltiplo de 10 (mínimo 10).');
        return;
    }
    if (valor > saldo) {
        mostrarError('No puedes apostar más fichas de las que tienes.');
        return;
    }

    saldo -= valor; // la apuesta se descuenta al comenzar
    apuesta = valor;
    enRonda = true;
    rondaTerminada = false;
    crupierOculta = true;
    manoJugador = [];
    manoCrupier = [];
    mostrarEstado('Repartiendo...');
    mostrarResultado('Repartiendo las cartas...');
    actualizarPantalla();
    actualizarBotones();

    await prepararMazo();
    // Las 4 cartas iniciales llegan en una sola llamada: jugador, crupier, jugador, crupier
    const cartas = await sacarCartas(4);
    manoJugador = [cartas[0], cartas[2]];
    manoCrupier = [cartas[1], cartas[3]];

    mostrarEstado('Turno del jugador');
    mostrarResultado('Tu turno: pide carta, plántate o dobla.');
    actualizarPantalla();

    // Si alguien tiene blackjack natural, la ronda termina de inmediato
    if (esBlackjack(manoJugador) || esBlackjack(manoCrupier)) {
        terminarRonda();
    }
};

const pedirCarta = async () => {
    ocultarError();
    manoJugador.push(await sacarCarta());
    actualizarPantalla();
    const { total } = calcularMano(manoJugador);
    if (total > 21) {
        terminarRonda();
    } else if (total === 21) {
        await plantarse(); // con 21 el jugador se planta solo
    }
};

const plantarse = async () => {
    ocultarError();
    await turnoCrupier();
    terminarRonda();
};

const doblarApuesta = async () => {
    ocultarError();
    if (manoJugador.length !== 2 || saldo < apuesta) {
        mostrarError('No puedes doblar la apuesta en este momento.');
        return;
    }
    saldo -= apuesta;
    apuesta *= 2;
    manoJugador.push(await sacarCarta()); // al doblar se recibe una sola carta
    actualizarPantalla();
    if (calcularMano(manoJugador).total > 21) {
        terminarRonda();
    } else {
        await plantarse();
    }
};

// El crupier pide carta mientras tenga menos de 17 y se planta en todo 17
const turnoCrupier = async () => {
    crupierOculta = false;
    mostrarEstado('Turno del crupier');
    mostrarResultado('El crupier descubre su carta...');
    actualizarPantalla();
    while (calcularMano(manoCrupier).total < 17) {
        manoCrupier.push(await sacarCarta());
        actualizarPantalla();
    }
};

const terminarRonda = () => {
    crupierOculta = false;
    enRonda = false;
    rondaTerminada = true;

    const totalJugador = calcularMano(manoJugador).total;
    const totalCrupier = calcularMano(manoCrupier).total;
    const bjJugador = esBlackjack(manoJugador);
    const bjCrupier = esBlackjack(manoCrupier);

    let resultado;
    let tipo;
    let texto;
    let pago = 0; // fichas que se devuelven (incluyen la apuesta)

    if (totalJugador > 21) {
        resultado = 'Derrota';
        tipo = 'lose';
        texto = 'Te pasaste de 21. Pierdes tu apuesta.';
    } else if (bjJugador && !bjCrupier) {
        resultado = 'Blackjack';
        tipo = 'win';
        pago = apuesta * 2.5;
        texto = `¡Blackjack! Recibes ${pago} fichas.`;
    } else if (bjCrupier && !bjJugador) {
        resultado = 'Derrota';
        tipo = 'lose';
        texto = 'El crupier tiene blackjack. Pierdes tu apuesta.';
    } else if (totalCrupier > 21) {
        resultado = 'Victoria';
        tipo = 'win';
        pago = apuesta * 2;
        texto = `El crupier se pasó de 21. ¡Ganas! Recibes ${pago} fichas.`;
    } else if (totalJugador > totalCrupier) {
        resultado = 'Victoria';
        tipo = 'win';
        pago = apuesta * 2;
        texto = `¡Ganas! ${totalJugador} contra ${totalCrupier}. Recibes ${pago} fichas.`;
    } else if (totalJugador < totalCrupier) {
        resultado = 'Derrota';
        tipo = 'lose';
        texto = `Pierdes: el crupier tiene ${totalCrupier} y tú ${totalJugador}.`;
    } else {
        resultado = 'Empate';
        tipo = 'push';
        pago = apuesta;
        texto = `Empate a ${totalJugador}. Se te devuelve la apuesta.`;
    }

    saldo += pago;
    numeroRonda++;
    const registro = {
        ronda: numeroRonda,
        apuesta,
        puntosJugador: totalJugador,
        puntosCrupier: totalCrupier,
        resultado,
        saldo
    };
    historial.push(registro);
    agregarFilaHistorial(registro);
    guardarEstado();

    if (saldo < APUESTA_MINIMA) {
        texto += ` Te quedaste sin fichas: pulsa «Nueva ronda» para reiniciar con ${SALDO_INICIAL}.`;
    }
    mostrarResultado(texto, tipo);
    mostrarEstado('Ronda terminada');
    actualizarPantalla();
    actualizarBotones();
};

const nuevaRonda = () => {
    ocultarError();
    if (saldo < APUESTA_MINIMA) {
        saldo = SALDO_INICIAL;
        guardarEstado();
    }
    manoJugador = [];
    manoCrupier = [];
    apuesta = 0;
    rondaTerminada = false;
    crupierOculta = true;
    sugerenciaP.textContent = 'Inicia una ronda para consultar una sugerencia.';
    probabilidadOut.textContent = '—';
    mostrarResultado('Prepara tu apuesta para comenzar.');
    mostrarEstado('Sin iniciar');
    actualizarPantalla();
    actualizarBotones();
};

// ================== EVENTOS ==================
// Ejecuta una acción bloqueando los botones mientras espera (evita el doble clic)
const ejecutar = async (accion) => {
    if (ocupado) return;
    ocupado = true;
    actualizarBotones();
    try {
        await accion();
    } catch (error) {
        console.error(error);
        mostrarError('Ocurrió un error inesperado. Intenta de nuevo.');
    } finally {
        ocupado = false;
        actualizarBotones();
    }
};

const conectarEventos = () => {
    botonIniciar.addEventListener('click', () => ejecutar(iniciarRonda));
    botonPedir.addEventListener('click', () => ejecutar(pedirCarta));
    botonPlantarse.addEventListener('click', () => ejecutar(plantarse));
    botonDoblar.addEventListener('click', () => ejecutar(doblarApuesta));
    botonSugerencia.addEventListener('click', () => ejecutar(consultarSugerencia));
    botonProbabilidad.addEventListener('click', () => ejecutar(consultarProbabilidad));
    botonNuevaRonda.addEventListener('click', nuevaRonda);

    // Enter en el campo de apuesta no recarga la página: empieza la ronda
    formularioApuesta.addEventListener('submit', (evento) => {
        evento.preventDefault();
        if (!botonIniciar.disabled) ejecutar(iniciarRonda);
    });

    if (botonTema) botonTema.addEventListener('click', cambiarTema);
};

// ================== INICIO DEL JUEGO ==================
cargarEstado();
iniciarTema();
conectarEventos();
actualizarPantalla();
actualizarBotones();
historial.forEach(agregarFilaHistorial);
