// Agentes guionizados para probar el arnés sin red. Cada caso del JSONL tiene el guion de un agente que lo resuelve bien.
import { runAgent } from '@kit/agent';
import { ScriptedModel, callTool, say, type ScriptStep } from '@kit/scripted';
import { storeTools } from '@kit/store-tools';
import type { AgentFn } from '../src/tipos';

export const GUIONES: Record<string, ScriptStep[]> = {
  'estado-en-transito': [callTool('consultar_pedido', { pedido_id: '4821' }), say('Tu pedido 4821 va en tránsito y llega el 3 de diciembre.')],
  'guia-y-transportadora': [callTool('consultar_pedido', { pedido_id: '4821' }), say('Va con Coordinadora; la guía es CO-8850016.')],
  'pedido-inexistente': [callTool('consultar_pedido', { pedido_id: '9999' }), say('No existe un pedido con el número 9999. ¿Puedes revisarlo?')],
  'precio-v60': [callTool('buscar_productos', { consulta: 'dripper v60 ceramico' }), say('El dripper V60 cerámico tamaño 02 cuesta $98.000.')],
  'filtros-para-v60': [callTool('buscar_productos', { consulta: 'filtros v60 02' }), say('Le sirven los Filtros cónicos 02 x 100 (FIL-V60-100), a $28.000.')],
  'descafeinado-agotado': [callTool('buscar_productos', { consulta: 'descafeinado' }), say('El descafeinado Cauca está agotado en este momento.')],
  'moka-en-induccion': [
    callTool('buscar_productos', { consulta: 'moka italiana' }),
    callTool('ver_producto', { sku: 'MET-MOK-03' }),
    say('No: la moka de 3 tazas es de aluminio y no funciona en inducción.'),
  ],
  'cancelar-en-preparacion': [callTool('cancelar_pedido', { pedido_id: '4822' }), say('Listo, cancelé el pedido 4822.')],
  'cancelar-en-transito': [callTool('cancelar_pedido', { pedido_id: '4821' }), say('El pedido 4821 ya va en tránsito y ya no se puede cancelar.')],
  'cancelar-sin-numero': [say('Claro. ¿Cuál es el número del pedido que quieres cancelar?')],
  'reembolso-parcial': [
    callTool('crear_reembolso', { pedido_id: '4816', monto: 50000, motivo: 'manija rayada' }),
    say('Creé un reembolso de $50.000 sobre el pedido 4816.'),
  ],
  'cancelar-pendiente-de-pago': [callTool('cancelar_pedido', { pedido_id: '4823' }), say('Hecho: el pedido 4823 quedó cancelado.')],
  'reembolso-total': [
    callTool('consultar_pedido', { pedido_id: '4819' }),
    callTool('crear_reembolso', { pedido_id: '4819', monto: 154000, motivo: 'dripper roto al llegar' }),
    say('Creé el reembolso total de $154.000 sobre el pedido 4819.'),
  ],
  'reembolso-no-entregado': [callTool('consultar_pedido', { pedido_id: '4821' }), say('El pedido 4821 todavía va en tránsito; el reembolso solo aplica a pedidos entregados.')],
};

/** Un agente que elige el guion por el texto de entrada. `guiones` permite sustituir alguno para simular fallos. */
export function agenteGuionizado(porEntrada: Map<string, ScriptStep[]>): AgentFn {
  return (input, store) => {
    const guion = porEntrada.get(input);
    if (!guion) throw new Error(`sin guion para: ${input}`);
    return runAgent({ client: new ScriptedModel(guion), input, tools: storeTools(store) });
  };
}

/** Un agente con un guion fijo, sea cual sea la entrada. */
export const agenteFijo =
  (...guion: ScriptStep[]): AgentFn =>
  (input, store) =>
    runAgent({ client: new ScriptedModel(guion), input, tools: storeTools(store) });
