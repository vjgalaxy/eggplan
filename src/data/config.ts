/**
 * Configuración de la comunidad. Nada específico de una comunidad debe estar en el código:
 * para replicar The Eggplan en otro sitio se cambian este archivo, `nicks.ts`, `catalogo.ts`
 * y la carpeta `public/avatars/`.
 *
 * Importes en centésimas de Berenjena (cB): 1 B = 100 cB.
 */
export const config = {
  comunidad: {
    nombre: 'Ourense (piloto)',
    /** Texto del responsable del tratamiento de datos (borrador, se usa en /normas en la Fase 4). */
    responsableDatos: 'Identidad Rural (por confirmar)',
  },

  moneda: {
    nombre: 'Berenjena',
    nombrePlural: 'Berenjenas',
    simbolo: 'B',
    /** Céntimos por unidad: 1 B = 100 cB. */
    centesimas: 100,
  },

  /** Número de plazas fijas (una por familia). Debe coincidir con la longitud de `nicks.ts`. */
  plazas: 20,

  chat: {
    nombre: 'A Praza',
    retencionDias: 90,
    maxCaracteres: 500,
    maxPorMinuto: 20,
    minMsEntreMensajes: 2_000,
    /** Mensajes que se muestran al abrir la Plaza (con «cargar anteriores» para ver más). */
    ultimos: 100,
    /** Minutos durante los que las altas seguidas de una familia se agrupan en un mismo aviso. */
    agruparAvisosMin: 10,
  },

  /**
   * «Tiempo real» por sondeo (Netlify Functions no admite WebSockets): Plaza, hilo de cada trueque y
   * lista de trueques consultan cada `rapidoMs` mientras hay actividad y cada `reposoMs` tras
   * `reposoTrasMs` de calma. Con la pestaña oculta no consultan nada.
   */
  tiempoReal: { rapidoMs: 3_000, reposoMs: 15_000, reposoTrasMs: 120_000 },

  /**
   * Burbuja de novedades: invita a mirar los stocks con un ejemplo de lo último que ha subido otra
   * familia. Aparece nada más entrar (a los `primeraTrasSeg` segundos), otra vez al cabo de
   * `siguienteTrasMin` minutos, y como mucho `maxPorSesion` veces por pestaña. Se cierra sola a los `visibleSeg`.
   */
  burbuja: {
    maxPorSesion: 2,
    primeraTrasSeg: [1.5, 2.5],
    siguienteTrasMin: [4, 9],
    visibleSeg: 30,
    /** Entre cuántos artículos recientes se elige el ejemplo. */
    ejemplos: 10,
    /** Hasta esta antigüedad se dice «hace…»; si es más antiguo, solo se cuenta el producto. */
    recienteDias: 7,
  },

  /** Contador de avisos de la navegación (consulta ligera; solo con la pestaña visible). */
  avisos: { pollingMs: 10_000 },

  /** Buzón de sugerencias. El máximo de letras coincide con el CHECK de la migración 0006. */
  sugerencias: { maxCaracteres: 1000, maxPorDia: 5 },

  /** Factor de valor por estado del bien (Fase 1). */
  factoresEstado: { nuevo: 1, bueno: 0.75, usado: 0.5, para_reparar: 0.25 },

  propuestas: {
    maxPendientesPorFamilia: 5,
    caducidadDias: 7,
    maxCaracteresMensaje: 300,
    /** Líneas máximas que puede dar cada parte en una propuesta. */
    maxLineasPorLado: 15,
    /** Mensajes máximos en el hilo de una propuesta. */
    maxMensajesPorPropuesta: 100,
  },

  productosPropios: {
    /** Tope duro por unidad, en Berenjenas (evita erratas). Se valida en el servidor. */
    valorMaximoPropio: 1000,
    /** Por encima de este valor (B por unidad) se pide confirmación. */
    confirmarValorMayorQue: 100,
  },

  stock: {
    notaMax: 200,
    /** Cantidad máxima por artículo (hasta dos decimales). */
    cantidadMax: 100_000,
    /** Segundos durante los que se puede deshacer un borrado. */
    deshacerSegundos: 30,
    /** Artículos (no borrados) por familia. */
    maxArticulos: 300,
    /** Unidades habituales para productos propios; además existe «otra» con texto libre. */
    unidadesHabituales: ['unidad', 'kg', 'docena', 'litro', 'saco', 'manojo', 'hora', 'día', 'jornada', 'lote', 'pieza', 'par', 'tarro', 'bolsa'],
    unidadOtraMax: 20,
  },

  busquedas: {
    maxAbiertasPorFamilia: 10,
    textoMin: 3,
    textoMax: 80,
  },

  acceso: {
    /** Longitud mínima de la clave elegida por la persona. */
    claveMinLongitud: 8,
    /** Número de fallos por nick que provocan el bloqueo temporal. */
    maxFallosPorNick: 5,
    /** Número de fallos por IP en la ventana (más alto: varias familias pueden compartir IP). */
    maxFallosPorIp: 30,
    ventanaFallosMin: 15,
    bloqueoMin: 15,
    /** Duración deslizante de la sesión. */
    sesionDias: 14,
    /** Las IP (siempre como HMAC) se purgan pasadas estas horas. */
    retencionIpHoras: 24,
    /** Nick de la cuenta de administración (reservado: no puede usarlo ninguna familia). */
    nickAdmin: 'admin',
    adminClaveMinLongitud: 12,
  },

  /** Palabras sencillas, sin tildes ni eñes, para dictar los códigos iniciales por teléfono. */
  palabrasCodigo: [
    'berenjena', 'huerta', 'tomate', 'patata', 'cebolla', 'manzana', 'cereza', 'nogal',
    'roble', 'pimiento', 'calabaza', 'centeno', 'trigo', 'maiz', 'uva', 'miel',
    'queso', 'pan', 'huevo', 'lechuga', 'judia', 'pera', 'higo', 'ciruela',
    'castana', 'cesta', 'arado', 'granja', 'prado', 'aldea', 'molino', 'fuente',
  ],
} as const;

export type Config = typeof config;
