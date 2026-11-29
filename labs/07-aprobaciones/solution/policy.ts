// Política de riesgo de Mostrador: qué acciones necesitan a una persona.
// Es código determinista: se puede probar, auditar y cambiar sin tocar el prompt.
import type { ApprovalPolicy } from './types';

/** Tope de la política de devoluciones: «todo reembolso superior a 200.000 pesos lo aprueba una persona». */
export const LIMITE_REEMBOLSO_AUTOMATICO = 200_000;

const auto = { requiresApproval: false, reason: '' };
const pedir = (reason: string) => ({ requiresApproval: true, reason });

export const mostradorPolicy: ApprovalPolicy = (action, tool) => {
  // Lo que no tiene efectos irreversibles nunca interrumpe a nadie.
  if (!tool.risky) return auto;

  if (action.name === 'crear_reembolso') {
    const monto = action.args.monto;
    if (typeof monto === 'number' && monto <= LIMITE_REEMBOLSO_AUTOMATICO) return auto;
    return pedir(`Reembolso de ${String(monto)} pesos: supera el tope automático de ${LIMITE_REEMBOLSO_AUTOMATICO}.`);
  }
  if (action.name === 'cancelar_pedido') return pedir('Cancelar un pedido es irreversible.');

  // Herramienta de riesgo que la política no conoce: se pregunta. Olvidar una regla no debe abrir una puerta.
  return pedir(`La política no tiene regla para "${action.name}" y la herramienta está marcada como de riesgo.`);
};
