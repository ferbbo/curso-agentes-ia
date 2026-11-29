// Conjunto dorado del lab: preguntas escritas como las haría un cliente por WhatsApp y la sección
// de las políticas que las responde. Este archivo viene resuelto.
// Se escribió leyendo los documentos, antes de mirar qué devolvía el buscador, e incluye a propósito
// preguntas sin tildes y preguntas que no comparten palabras con la sección que las responde.

export interface GoldenCase {
  pregunta: string;
  /** Ids de sección (`documento#seccion`) que contienen la respuesta. */
  esperados: string[];
}

export const GOLDEN: GoldenCase[] = [
  { pregunta: '¿Cuánto vale el envío a Bogotá?', esperados: ['envios#costo'] },
  { pregunta: '¿En cuántos días hábiles llega un pedido a Cali?', esperados: ['envios#tiempos-de-entrega'] },
  { pregunta: 'el pedido ya va en camino, puedo cambiar la direccion?', esperados: ['envios#cambios-de-direccion'] },
  { pregunta: '¿Cómo rastreo mi paquete?', esperados: ['envios#seguimiento'] },
  { pregunta: '¿Desde qué ciudad despachan?', esperados: ['envios#intro'] },
  { pregunta: 'Quiero cancelar mi pedido, ¿todavía se puede?', esperados: ['devoluciones#cancelar-un-pedido'] },
  { pregunta: '¿Cuántos días tengo para devolver un producto?', esperados: ['devoluciones#derecho-de-retracto'] },
  { pregunta: 'abri la bolsa de cafe y no me gusto, la puedo devolver?', esperados: ['devoluciones#derecho-de-retracto'] },
  { pregunta: 'Me llegó un producto equivocado, ¿quién paga el envío de regreso?', esperados: ['devoluciones#producto-defectuoso-o-equivocado'] },
  { pregunta: '¿Cuánto se demora el reembolso si pagué con Nequi?', esperados: ['devoluciones#como-se-paga-el-reembolso'] },
  { pregunta: '¿Quién aprueba un reembolso de 300.000 pesos?', esperados: ['devoluciones#reembolsos-que-requieren-revision'] },
  { pregunta: '¿Cuántos meses de garantía tiene un molino eléctrico?', esperados: ['garantia#plazos'] },
  { pregunta: 'conecte el molino a 220 y se quemo, lo cubre la garantia?', esperados: ['garantia#que-cubre'] },
  { pregunta: '¿Qué tengo que mandar para tramitar la garantía?', esperados: ['garantia#como-se-tramita'] },
  { pregunta: '¿Puedo pagar contra entrega?', esperados: ['pagos#intro'] },
  { pregunta: '¿Me dan factura a nombre de mi empresa?', esperados: ['pagos#facturacion'] },
  { pregunta: '¿Los precios ya incluyen el IVA?', esperados: ['pagos#precios'] },
  { pregunta: 'No alcancé a pagar ayer, ¿mi pedido se cancela solo?', esperados: ['pagos#pedidos-pendientes-de-pago'] },
  { pregunta: '¿Qué molienda uso para la prensa francesa?', esperados: ['preparacion#molienda-por-metodo'] },
  { pregunta: '¿A qué temperatura debe estar el agua?', esperados: ['preparacion#temperatura'] },
  { pregunta: '¿Puedo guardar el café en la nevera?', esperados: ['preparacion#conservacion'] },
  { pregunta: '¿Qué filtros le sirven a la cafetera Aire?', esperados: ['preparacion#compatibilidad-de-filtros'] },
  { pregunta: '¿Cuánta agua le pongo a 20 gramos de café?', esperados: ['preparacion#proporcion-recomendada'] },
  { pregunta: 'se me cayó el dripper y se rompió, ¿me lo cambian?', esperados: ['garantia#plazos'] },
];

/** Preguntas que las políticas no responden. Un buen sistema se abstiene en todas. */
export const SIN_RESPUESTA_EN_EL_CORPUS: string[] = [
  '¿Tienen tienda física en Cartagena?',
  '¿Cuál es el horario de atención los domingos?',
  '¿Tienen programa de puntos para clientes frecuentes?',
  '¿Qué opinas del partido de anoche?',
];
