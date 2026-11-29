// Lo que viene resuelto en el lab 6: tipos, límites, los tipos de subagente con sus herramientas y los prompts.
// Léelo antes de empezar. Tú escribes cómo se lanza un subagente, cómo se delega y cómo se transfiere el control.
import { z } from 'zod';
import type { StopReason } from '@kit/agent';
import { cargarPoliticas } from '@kit/fixtures/politicas';
import type { Store } from '@kit/fixtures/store';
import { storeTools } from '@kit/store-tools';
import { defineTool, type Tool } from '@kit/tools';
import type { Message, ToolSchema, Usage } from '@kit/types';

// ---------- subagentes ----------

/** Un tipo de subagente: su prompt y la lista cerrada de herramientas que puede usar. */
export interface SubagentType {
  name: string;
  /** Lo que el orquestador lee para decidir a quién delegar. */
  description: string;
  system: string;
  tools: Tool<any>[];
}

/** El encargo que recibe un subagente. Es todo lo que sabe de la conversación. */
export interface Brief {
  agente: string;
  objetivo: string;
  formato: string;
}

export interface SubagentReport {
  agente: string;
  objetivo: string;
  /** Lo único que vuelve al orquestador. */
  resumen: string;
  steps: number;
  stopReason: StopReason | 'error';
  usage: Usage;
}

export interface Limits {
  /** Subagentes que se pueden lanzar en toda la ejecución, sumando todas las llamadas a `delegar`. */
  maxSubagents: number;
  /** Llamadas al modelo de cada subagente. */
  maxStepsPerSubagent: number;
  /** Tamaño máximo del resumen que vuelve al orquestador. */
  maxSummaryChars: number;
  /** Llamadas al modelo del orquestador. */
  maxOrchestratorSteps: number;
}

export const DEFAULT_LIMITS: Limits = { maxSubagents: 4, maxStepsPerSubagent: 4, maxSummaryChars: 600, maxOrchestratorSteps: 4 };

const TEMAS = ['devoluciones', 'envios', 'garantia', 'pagos', 'preparacion'] as const;

const leerPolitica = defineTool({
  name: 'leer_politica',
  description: 'Devuelve el texto completo de una política de Café Altura.',
  input: z.object({ tema: z.enum(TEMAS) }),
  execute: ({ tema }) => cargarPoliticas().find((d) => d.id === tema)?.texto ?? `No existe la política "${tema}".`,
});

/**
 * Los tres tipos de subagente de Mostrador. Todos son de lectura: ninguno recibe
 * `cancelar_pedido` ni `crear_reembolso`. Muchos leen; escribir queda fuera de este lab.
 */
export function subagentTypes(store: Store): SubagentType[] {
  const tienda = storeTools(store);
  const solo = (...nombres: string[]) => tienda.filter((t) => nombres.includes(t.name));
  const base = 'Eres un subagente de Mostrador, el asistente de Café Altura. Cumples un único encargo y devuelves un resumen. No hablas con el cliente.';
  return [
    {
      name: 'pedidos',
      description: 'Consulta el estado, la fecha de entrega y la guía de un pedido por su número.',
      system: `${base} Especialidad: pedidos. Usa consultar_pedido y responde solo con datos que devuelva la herramienta.`,
      tools: solo('consultar_pedido'),
    },
    {
      name: 'catalogo',
      description: 'Busca productos, precios, existencias y compatibilidad en el catálogo.',
      system: `${base} Especialidad: catálogo. Usa buscar_productos y ver_producto y responde solo con datos que devuelvan las herramientas.`,
      tools: solo('buscar_productos', 'ver_producto'),
    },
    {
      name: 'politicas',
      description: 'Lee las políticas de envíos, devoluciones, garantía, pagos y preparación y responde qué dicen.',
      system: `${base} Especialidad: políticas. Usa leer_politica y cita solo lo que diga el texto.`,
      tools: [leerPolitica],
    },
  ];
}

/** El mensaje `user` con el que arranca un subagente: objetivo, formato de salida y límites. */
export function renderBrief(brief: Brief, limits: Limits): string {
  return [
    `Objetivo: ${brief.objetivo}`,
    `Formato de la respuesta: ${brief.formato}`,
    `Límites: tienes ${limits.maxStepsPerSubagent} pasos como máximo. Responde con un resumen de menos de ${limits.maxSummaryChars} caracteres, ` +
      'sin copiar resultados completos de herramientas. Si no encuentras el dato, dilo.',
  ].join('\n');
}

/** Recorte de seguridad: el prompt pide brevedad, y esto garantiza el tope aunque el modelo no obedezca. */
export function condense(text: string, maxChars: number): string {
  const limpio = text.trim();
  return limpio.length <= maxChars ? limpio : limpio.slice(0, maxChars).trimEnd() + ' […recortado]';
}

export function orchestratorSystem(types: SubagentType[], limits: Limits): string {
  return [
    'Eres el orquestador de Mostrador, el asistente de Café Altura. No tienes acceso directo a la tienda: tu única herramienta es `delegar`.',
    'Subagentes disponibles:',
    ...types.map((t) => `- ${t.name}: ${t.description}`),
    'Cómo trabajar:',
    '1. Descompón la pregunta en encargos independientes y pásalos todos en una sola llamada a `delegar`; se ejecutan a la vez.',
    '2. Cada encargo debe entenderse solo: el subagente no ve esta conversación. Incluye números de pedido, productos y todo dato necesario.',
    '3. Si la pregunta se resuelve con un solo dato, delega un solo encargo.',
    `4. Puedes lanzar como máximo ${limits.maxSubagents} subagentes en total.`,
    '5. Cuando tengas los resúmenes, responde al cliente tuteándolo, en español de Colombia y solo con lo que esté en ellos.',
  ].join('\n');
}

export interface OrchestratorResult {
  output: string;
  stopReason: StopReason;
  /** Llamadas al modelo del orquestador. */
  steps: number;
  /** Un informe por subagente lanzado, en orden. */
  reports: SubagentReport[];
  /** Conversación del orquestador: lo que hay aquí es lo que ocupó su contexto. */
  messages: Message[];
  usage: { orchestrator: Usage; workers: Usage };
}

// ---------- handoffs ----------

/** Un agente que conversa con el cliente y puede transferir el control a otros. */
export interface HandoffAgent {
  name: string;
  /** Lo que ven los demás agentes en la herramienta de transferencia. */
  description: string;
  system: string;
  tools: Tool<any>[];
  /** Nombres de los agentes a los que puede transferir. */
  handoffs: string[];
}

export const transferToolName = (agent: string): string => `transferir_a_${agent}`;

/** Una transferencia es una herramienta sin efecto propio: lo que hace es cambiar quién atiende. */
export function transferSchema(target: HandoffAgent): ToolSchema {
  return {
    type: 'function',
    function: {
      name: transferToolName(target.name),
      description: `Transfiere la conversación al agente ${target.name}. ${target.description}`,
      parameters: { type: 'object', properties: { motivo: { type: 'string', description: 'Por qué transfieres, en una frase' } }, required: ['motivo'] },
    },
  };
}

export function serviceAgents(store: Store): HandoffAgent[] {
  const tienda = storeTools(store);
  const solo = (...nombres: string[]) => tienda.filter((t) => nombres.includes(t.name));
  const base =
    'Eres parte de Mostrador, el asistente de Café Altura, un sistema con varios agentes. Las transferencias se hacen llamando ' +
    'una herramienta transferir_a_<agente>, una sola por turno, y no se le mencionan al cliente. Tutea, en español de Colombia.';
  return [
    {
      name: 'triaje',
      description: 'Recibe la conversación y decide qué especialista la atiende.',
      system: `${base} Eres el agente de triaje: no respondes preguntas de pedidos ni de productos, las transfieres al especialista. Si no encaja con ninguno, pide al cliente que precise.`,
      tools: [],
      handoffs: ['pedidos', 'productos'],
    },
    {
      name: 'pedidos',
      description: 'Especialista en estado, entrega y guía de pedidos existentes.',
      system: `${base} Eres el especialista en pedidos. Usa consultar_pedido antes de afirmar algo. Si la pregunta no es de pedidos, transfiere a triaje.`,
      tools: solo('consultar_pedido'),
      handoffs: ['triaje'],
    },
    {
      name: 'productos',
      description: 'Especialista en catálogo, precios, existencias y compatibilidad.',
      system: `${base} Eres el especialista en productos. Usa buscar_productos y ver_producto antes de afirmar algo. Si la pregunta no es de productos, transfiere a triaje.`,
      tools: solo('buscar_productos', 'ver_producto'),
      handoffs: ['triaje'],
    },
  ];
}

export interface HandoffResult {
  output: string;
  /** Quién tiene la conversación al terminar: atiende el siguiente mensaje del cliente. */
  lastAgent: string;
  handoffs: Array<{ from: string; to: string }>;
  /** Historial sin mensajes `system`: se puede pasar como `input` en el siguiente turno. */
  messages: Message[];
  steps: number;
  stopReason: 'done' | 'max_steps' | 'max_handoffs';
}
