// =====================================================================
// api.js — Todo lo relacionado con las APIs (Cards y Blackjack Strategy)
//
// Basado en App.js, con los mismos nombres.
// Las keys y las direcciones están en config.js
//
// Usa cosas de OTROS archivos (solo cuando se ejecutan las funciones):
//   - interfaz.js: mostrarError, ocultarError, sugerenciaP, probabilidadOut
//   - juego.js: manoJugador, manoCrupier, calcularMano, valorCarta
// =====================================================================

// ================== ESTADO DEL MAZO ==================
let mazoLocal = [];
let idMazoApi = null;
let cartasRestantes = 0;

// ================== LLAMADAS A LAS APIs ==================
// Mensajes para el usuario según el código de error HTTP
const MENSAJES_ERROR = {
    401: 'La API key no es válida o falta.',
    402: 'No hay una suscripción activa para esta API.',
    403: 'La API key no tiene permiso para esta API.',
    404: 'La API no encontró lo que se pidió.',
    429: 'Se hicieron demasiadas peticiones a la API. Espera unos segundos.',
    500: 'El servidor de la API tiene problemas. Intenta más tarde.'
};

// El plan gratis permite 2 peticiones por segundo: se deja una pausa entre llamadas
const PAUSA_ENTRE_LLAMADAS = 550;
let ultimaLlamada = 0;

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

const llamarApi = async (base, key, ruta, parametros = {}) => {
    const consulta = new URLSearchParams(parametros).toString();
    const url = `${base}${ruta}${consulta ? '?' + consulta : ''}`;

    // Pausa para no pasar el límite de peticiones por segundo
    const falta = ultimaLlamada + PAUSA_ENTRE_LLAMADAS - Date.now();
    if (falta > 0) await esperar(falta);
    ultimaLlamada = Date.now();

    console.log('Url de la peticion', url);
    let respuesta;
    try {
        respuesta = await fetch(url, { headers: { 'x-oanor-key': key } });
    } catch (error) {
        throw new Error('No hay conexión con el servidor de la API.');
    }
    if (!respuesta.ok) {
        const mensaje = MENSAJES_ERROR[respuesta.status]
            ?? (respuesta.status >= 500 ? MENSAJES_ERROR[500] : `Error ${respuesta.status} en ${ruta}.`);
        throw new Error(mensaje);
    }
    const datos = await respuesta.json();
    console.log('Respuesta de', ruta, datos);
    return datos;
};

// ================== CARTAS (Deck of Cards API) ==================
const NOMBRES_VALOR = { ACE: 'A', KING: 'K', QUEEN: 'Q', JACK: 'J', '0': '10', '1': 'A' };
const SIMBOLOS_PALO = {
    S: '♠', SPADES: '♠', H: '♥', HEARTS: '♥',
    D: '♦', DIAMONDS: '♦', C: '♣', CLUBS: '♣'
};

// Convierte lo que devuelva la API a un formato único
const normalizarCarta = (carta) => {
    let valor = String(carta.value ?? carta.rank ?? String(carta.code ?? '?').slice(0, -1)).toUpperCase();
    valor = NOMBRES_VALOR[valor] ?? valor;
    const palo = String(carta.suit ?? String(carta.code ?? '?').slice(-1)).toUpperCase();
    const imagen = carta.image ?? carta.images?.png ?? carta.img ?? '';
    return { valor, palo: SIMBOLOS_PALO[palo] ?? palo, imagen };
};

// Saca la lista de cartas de la respuesta (viene dentro de "data")
const extraerCartas = (datos) => {
    if (Array.isArray(datos)) return datos;
    const info = datos.data ?? datos;
    if (Array.isArray(info)) return info;
    return info.cards ?? info.draw ?? [];
};

const crearMazoLocal = () => {
    const valores = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    const palos = ['♠', '♥', '♦', '♣'];
    const mazo = [];
    palos.forEach((palo) => {
        valores.forEach((valor) => mazo.push({ valor, palo, imagen: '' }));
    });
    // Barajar (Fisher-Yates)
    for (let i = mazo.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [mazo[i], mazo[j]] = [mazo[j], mazo[i]];
    }
    return mazo;
};

const prepararMazo = async () => {
    mazoLocal = crearMazoLocal();
    idMazoApi = null;
    cartasRestantes = 52;
    try {
        const datos = await llamarApi(URL_CARTAS, API_KEY_CARTAS, '/deck');
        const info = datos.data ?? datos; // la respuesta viene dentro de "data"
        idMazoApi = info.deck_id ?? info.id ?? null;
        const cartas = extraerCartas(datos);
        if (cartas.length >= 52) {
            mazoLocal = cartas.map(normalizarCarta);
        }
    } catch (error) {
        console.warn('No se pudo usar la API de cartas, se usa mazo local.', error);
        mostrarError(`${error.message} Se usa el mazo local.`);
    }
};

// Saca varias cartas en UNA sola llamada (sirve para repartir las 4 iniciales)
const sacarCartas = async (cantidad = 1) => {
    let cartas = [];
    if (idMazoApi) {
        try {
            const datos = await llamarApi(URL_CARTAS, API_KEY_CARTAS, '/draw', { deck_id: idMazoApi, count: cantidad });
            cartas = extraerCartas(datos).map(normalizarCarta);
        } catch (error) {
            console.warn('Falló /draw, se usa mazo local.', error);
            mostrarError(`${error.message} Se usa el mazo local.`);
            idMazoApi = null;
        }
    }
    // Si la API no dio todas las cartas, se completa con el mazo local
    while (cartas.length < cantidad) {
        if (mazoLocal.length === 0) mazoLocal = crearMazoLocal();
        cartas.push(mazoLocal.pop());
    }
    cartasRestantes -= cantidad;
    return cartas.slice(0, cantidad);
};

const sacarCarta = async () => {
    const cartas = await sacarCartas(1);
    return cartas[0];
};

// ================== ASISTENTE (Blackjack Strategy API) ==================
// La API responde la jugada en inglés; aquí se muestra en español
const JUGADAS = {
    hit: 'Pedir carta',
    stand: 'Plantarse',
    double: 'Doblar apuesta',
    split: 'Dividir pareja (en esta versión no se puede dividir)'
};

const textoDeRespuesta = (datos) => {
    if (typeof datos === 'string') return datos;
    const info = datos.data ?? datos; // la respuesta viene dentro de "data"
    const candidato = info.action_label ?? info.recommendation ?? info.action ?? info.move ?? info.advice ?? info.strategy;
    if (!candidato) return JSON.stringify(datos);
    const texto = String(candidato);
    return JUGADAS[texto.toLowerCase()] ?? texto;
};

// Recomendación simple por si la API falla
const sugerenciaLocal = () => {
    const { total, blanda } = calcularMano(manoJugador);
    const visible = valorCarta(manoCrupier[0]);
    if (total >= 17) return 'Plantarse';
    if (blanda && total <= 17) return 'Pedir carta';
    if (total >= 13 && visible <= 6) return 'Plantarse';
    if (total === 12 && visible >= 4 && visible <= 6) return 'Plantarse';
    if (total === 11 || (total === 10 && visible < 10)) {
        return manoJugador.length === 2 ? 'Doblar apuesta' : 'Pedir carta';
    }
    return 'Pedir carta';
};

const consultarSugerencia = async () => {
    ocultarError();
    sugerenciaP.textContent = 'Consultando...';
    const cartasJugador = manoJugador.map((c) => c.valor).join(',');
    const cartaCrupier = manoCrupier[0].valor;
    try {
        // La API espera "cards" y "dealer", con las cartas en minúscula (a, k, q, j)
        const datos = await llamarApi(URL_ESTRATEGIA, API_KEY_ESTRATEGIA, '/strategy', {
            cards: cartasJugador.toLowerCase(),
            dealer: cartaCrupier.toLowerCase()
        });
        sugerenciaP.textContent = `Jugada recomendada: ${textoDeRespuesta(datos)}`;
    } catch (error) {
        console.warn('Falló /strategy, se usa cálculo local.', error);
        mostrarError(`${error.message} Se usa el cálculo local.`);
        sugerenciaP.textContent = `Jugada recomendada (cálculo local): ${sugerenciaLocal()}`;
    }
};

// Probabilidad aproximada de que el crupier se pase, según su carta visible
const PROBABILIDAD_LOCAL = { '2': 35, '3': 37, '4': 40, '5': 42, '6': 42, '7': 26, '8': 24, '9': 23, '10': 23, 'A': 11 };

const consultarProbabilidad = async () => {
    ocultarError();
    probabilidadOut.textContent = 'Consultando...';
    const cartaCrupier = manoCrupier[0].valor;
    try {
        // La API espera "dealer", con la carta en minúscula
        const datos = await llamarApi(URL_ESTRATEGIA, API_KEY_ESTRATEGIA, '/dealer-odds', {
            dealer: cartaCrupier.toLowerCase()
        });
        const info = datos.data ?? datos; // la respuesta viene dentro de "data"
        const bust = info.bust_probability_pct ?? info.bust ?? info.bust_probability ?? info.probability ?? info.bust_chance;
        probabilidadOut.textContent = bust !== undefined ? `${bust}%` : textoDeRespuesta(datos);
    } catch (error) {
        console.warn('Falló /dealer-odds, se usa tabla local.', error);
        mostrarError(`${error.message} Se usa la tabla local.`);
        const valor = ['J', 'Q', 'K'].includes(cartaCrupier) ? '10' : cartaCrupier;
        probabilidadOut.textContent = `${PROBABILIDAD_LOCAL[valor]}% (aprox. local)`;
    }
};
