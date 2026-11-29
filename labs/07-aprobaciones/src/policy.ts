// Política de riesgo de Mostrador: qué acciones necesitan a una persona.
// Es código determinista: se puede probar, auditar y cambiar sin tocar el prompt.
import type { ApprovalPolicy } from './types';

/** Tope de la política de devoluciones: «todo reembolso superior a 200.000 pesos lo aprueba una persona». */
export const LIMITE_REEMBOLSO_AUTOMATICO = 200_000;

/**
 * Reglas (las pruebas del hito 1 las fijan):
 *  - una herramienta sin `risky` nunca pide aprobación;
 *  - `crear_reembolso` se ejecuta sola hasta el tope, incluido, y pide aprobación por encima;
 *  - `cancelar_pedido` siempre pide aprobación;
 *  - cualquier otra herramienta `risky` pide aprobación, aunque no tenga regla propia.
 * `reason` es lo que leerá la persona que aprueba: di qué acción es y por qué se le pregunta.
 */
export const mostradorPolicy: ApprovalPolicy = (_action, _tool) => {
  throw new Error('TODO(hito 1): decide si la acción necesita a una persona');
};
