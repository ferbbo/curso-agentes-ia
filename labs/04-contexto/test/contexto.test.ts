import { describe, expect, it } from 'vitest';
import type { Message } from '@kit/types';
import { estimateTokens } from '@kit/tokens';
import { ScriptedModel, callTool, say, toolCall } from '@kit/scripted';
import { toSchemas } from '@kit/tools';
import { cargarPoliticas } from '@kit/fixtures/politicas';
import { SUMMARY_PREFIX, STUB_PREFIX, clearOldToolResults, compact, findCut, fitToBudget, measureContext, politicaTool, runAgent } from '../src/index';

const SYSTEM = 'Eres Mostrador, el asistente de Café Altura. Responde con las políticas de la tienda.';
const politicas = cargarPoliticas();
const TURNOS = [
  { id: 'envios', pregunta: '¿Cuánto cuesta el envío a Cali?', respuesta: 'El envío a Cali cuesta 14.000 pesos y tarda de 2 a 4 días hábiles.' },
  { id: 'devoluciones', pregunta: '¿Puedo devolver un molino que ya usé?', respuesta: 'No por retracto: el producto debe estar sin usar. Si llegó defectuoso, repórtalo en 5 días.' },
  { id: 'garantia', pregunta: '¿Qué garantía tiene el molino eléctrico?', respuesta: 'El molino eléctrico tiene 12 meses de garantía por defectos de fabricación.' },
  { id: 'pagos', pregunta: '¿Puedo pagar contra entrega?', respuesta: 'No hay pago contra entrega. Recibimos tarjeta, PSE, Nequi y Daviplata.' },
  { id: 'preparacion', pregunta: '¿Qué molienda uso para la prensa francesa?', respuesta: 'Para prensa francesa usa molienda gruesa, en proporción de 1 a 12.' },
];
const RESUMEN = 'El cliente preguntó por el envío a Cali (14.000 pesos, 2 a 4 días hábiles) y por la devolución de un molino usado (no aplica retracto).';

/** Sistema + n turnos de «pregunta → leer_politica → resultado largo → respuesta corta»: 1 + 4n mensajes. */
function conversacion(turnos = TURNOS.length): Message[] {
  const m: Message[] = [{ role: 'system', content: SYSTEM }];
  TURNOS.slice(0, turnos).forEach((t, i) => {
    m.push({ role: 'user', content: t.pregunta });
    m.push({ role: 'assistant', content: null, tool_calls: [toolCall('leer_politica', { id: t.id }, `call_${i + 1}`)] });
    m.push({ role: 'tool', tool_call_id: `call_${i + 1}`, content: politicas.find((p) => p.id === t.id)!.texto });
    m.push({ role: 'assistant', content: t.respuesta });
  });
  return m;
}

const roles = (mensajes: Message[]) => mensajes.map((m) => m.role);
const resultados = (mensajes: Message[]) => mensajes.filter((m) => m.role === 'tool');

/** Cada `tool_call` tiene su mensaje `tool` y cada mensaje `tool` responde a un `tool_call` anterior. */
function paresCompletos(mensajes: Message[]): boolean {
  const pedidos = new Set<string>();
  const respondidos = new Set<string>();
  for (const m of mensajes) {
    if (m.role === 'assistant') for (const c of m.tool_calls ?? []) pedidos.add(c.id);
    if (m.role === 'tool') {
      if (!pedidos.has(m.tool_call_id)) return false;
      respondidos.add(m.tool_call_id);
    }
  }
  return pedidos.size === respondidos.size;
}

describe('hito 1: medir', () => {
  it('hito 1: measureContext reparte los tokens por categoría y la suma es el total', () => {
    const mensajes = conversacion();
    const r = measureContext(mensajes);
    expect(r.system).toBe(estimateTokens([mensajes[0]!]));
    expect(r.toolResults).toBe(estimateTokens(resultados(mensajes)));
    expect(r.conversation).toBe(estimateTokens(mensajes.filter((m) => m.role === 'user' || m.role === 'assistant')));
    expect(r.tools).toBe(0);
    expect(r.total).toBe(estimateTokens(mensajes));
  });

  it('hito 1: measureContext cuenta aparte los esquemas de herramientas', () => {
    const mensajes = conversacion(1);
    const esquemas = toSchemas([politicaTool()]);
    const r = measureContext(mensajes, esquemas);
    expect(r.tools).toBe(estimateTokens(JSON.stringify(esquemas)));
    expect(r.total).toBe(estimateTokens(mensajes) + r.tools);
  });

  it('hito 1: en una conversación con herramientas, los resultados ocupan más que todo lo demás junto', () => {
    const r = measureContext(conversacion());
    expect(r.toolResults).toBeGreaterThan(r.system + r.conversation);
  });
});

describe('hito 2: limpiar resultados antiguos', () => {
  it('hito 2: conserva los últimos resultados y sustituye los anteriores por un aviso corto', () => {
    const antes = conversacion();
    const despues = clearOldToolResults(antes, 2);
    const [r1, r2, r3, r4, r5] = resultados(despues).map((m) => m.content ?? '');
    for (const retirado of [r1, r2, r3]) {
      expect(retirado!.startsWith(STUB_PREFIX)).toBe(true);
      expect(retirado!.length).toBeLessThan(160);
    }
    expect(r4).toBe(politicas.find((p) => p.id === 'pagos')!.texto);
    expect(r5).toBe(politicas.find((p) => p.id === 'preparacion')!.texto);
    expect(estimateTokens(despues)).toBeLessThan(estimateTokens(antes) * 0.7);
  });

  it('hito 2: mantiene la estructura: mismos mensajes, mismos roles y mismos tool_call_id', () => {
    const antes = conversacion();
    const despues = clearOldToolResults(antes, 1);
    expect(roles(despues)).toEqual(roles(antes));
    expect(resultados(despues).map((m) => m.role === 'tool' && m.tool_call_id)).toEqual(['call_1', 'call_2', 'call_3', 'call_4', 'call_5']);
    expect(paresCompletos(despues)).toBe(true);
    expect(despues.filter((m) => m.role !== 'tool')).toEqual(antes.filter((m) => m.role !== 'tool'));
  });

  it('hito 2: no modifica el array ni los mensajes que recibe', () => {
    const antes = conversacion();
    const copia = structuredClone(antes);
    const despues = clearOldToolResults(antes, 0);
    expect(antes).toEqual(copia);
    expect(despues).not.toBe(antes);
    expect(resultados(despues).every((m) => (m.content ?? '').startsWith(STUB_PREFIX))).toBe(true);
  });

  it('hito 2: no sustituye un resultado que ya es más corto que el aviso', () => {
    const mensajes: Message[] = [
      { role: 'user', content: 'Cancela el 4822' },
      { role: 'assistant', content: null, tool_calls: [toolCall('cancelar_pedido', { pedido_id: '4822' }, 'call_1')] },
      { role: 'tool', tool_call_id: 'call_1', content: '{"id":"4822","estado":"cancelado"}' },
      { role: 'assistant', content: 'Listo, el pedido 4822 quedó cancelado.' },
    ];
    expect(clearOldToolResults(mensajes, 0)).toEqual(mensajes);
  });

  it('hito 2: aplicarla dos veces da lo mismo que aplicarla una', () => {
    const una = clearOldToolResults(conversacion(), 1);
    expect(clearOldToolResults(una, 1)).toEqual(una);
  });
});

describe('hito 3: compactar sin romper la estructura', () => {
  it('hito 3: findCut conserva literales los mensajes recientes que caben', () => {
    const mensajes = conversacion();
    const ultimoTurno = estimateTokens(mensajes.slice(-4));
    expect(findCut(mensajes, ultimoTurno)).toBe(mensajes.length - 4);
    expect(findCut(mensajes, 100_000)).toBe(1); // todo cabe: no hay nada que resumir después del sistema
  });

  it('hito 3: findCut nunca deja un resultado separado de su tool_call', () => {
    const mensajes = conversacion();
    const total = estimateTokens(mensajes);
    for (let keep = 0; keep <= total; keep += 7) {
      const cut = findCut(mensajes, keep);
      expect(mensajes[cut]?.role).not.toBe('tool');
      expect(paresCompletos(mensajes.slice(cut))).toBe(true);
    }
  });

  it('hito 3: findCut conserva siempre el último mensaje y nunca corta dentro del prefijo de sistema', () => {
    const mensajes = conversacion();
    expect(findCut(mensajes, 0)).toBe(mensajes.length - 1);
    // Si el último mensaje es un resultado, lo reciente empieza en el assistant que lo pidió.
    const aMitadDeTurno = mensajes.slice(0, -1);
    expect(findCut(aMitadDeTurno, 0)).toBe(aMitadDeTurno.length - 2);
    expect(findCut([{ role: 'system', content: SYSTEM }], 0)).toBe(1);
    expect(findCut(mensajes, 100_000)).toBeGreaterThanOrEqual(1);
  });

  it('hito 3: compact sustituye los turnos antiguos por un resumen y deja lo reciente literal', async () => {
    const mensajes = conversacion();
    const resumidor = new ScriptedModel([say(RESUMEN)]);
    const compactado = await compact(mensajes, { client: resumidor, keepRecentTokens: estimateTokens(mensajes.slice(-8)) });
    expect(roles(compactado)).toEqual(['system', 'user', 'user', 'assistant', 'tool', 'assistant', 'user', 'assistant', 'tool', 'assistant']);
    expect(compactado[1]).toEqual({ role: 'user', content: SUMMARY_PREFIX + RESUMEN });
    expect(compactado.slice(2)).toEqual(mensajes.slice(-8));
    expect(estimateTokens(compactado)).toBeLessThan(estimateTokens(mensajes));
  });

  it('hito 3: compact no toca el mensaje de sistema ni deja pares incompletos', async () => {
    const mensajes = conversacion();
    for (const keep of [0, 60, 200, 400, 800]) {
      const compactado = await compact(mensajes, { client: new ScriptedModel([say(RESUMEN)]), keepRecentTokens: keep });
      expect(compactado[0]).toBe(mensajes[0]);
      expect(compactado.filter((m) => m.role === 'system')).toHaveLength(1);
      expect(paresCompletos(compactado)).toBe(true);
    }
  });

  it('hito 3: compact le pide el resumen al modelo solo con lo antiguo y sin herramientas', async () => {
    const mensajes = conversacion();
    const resumidor = new ScriptedModel([say(RESUMEN)]);
    await compact(mensajes, { client: resumidor, model: 'modelo-barato', keepRecentTokens: estimateTokens(mensajes.slice(-4)) });
    expect(resumidor.turns).toBe(1);
    const peticion = resumidor.last;
    expect(peticion.model).toBe('modelo-barato');
    expect(peticion.tools).toBeUndefined();
    expect(peticion.messages[0]!.role).toBe('system');
    expect(peticion.messages[0]!.content).not.toBe(SYSTEM);
    const transcripcion = peticion.messages.at(-1)!.content ?? '';
    expect(transcripcion).toContain('¿Cuánto cuesta el envío a Cali?');
    expect(transcripcion).toContain('14.000 pesos');
    expect(transcripcion).not.toContain('prensa francesa usa molienda gruesa'); // el último turno no se resume
  });

  it('hito 3: si no hay nada antiguo que resumir, compact devuelve lo mismo sin llamar al modelo', async () => {
    const mensajes = conversacion(1);
    const resumidor = new ScriptedModel([]);
    expect(await compact(mensajes, { client: resumidor, keepRecentTokens: 100_000 })).toBe(mensajes);
    expect(resumidor.turns).toBe(0);
  });

  it('hito 3: si el resumen llega vacío, compact conserva el historial original', async () => {
    const mensajes = conversacion();
    expect(await compact(mensajes, { client: new ScriptedModel([say('  ')]), keepRecentTokens: 200 })).toBe(mensajes);
    expect(await compact(mensajes, { client: new ScriptedModel([{ role: 'assistant', content: null }]), keepRecentTokens: 200 })).toBe(mensajes);
  });

  it('hito 3: una segunda compactación deja un solo resumen y no resume un resumen suelto', async () => {
    const mensajes = conversacion();
    const primera = await compact(mensajes, { client: new ScriptedModel([say(RESUMEN)]), keepRecentTokens: estimateTokens(mensajes.slice(-8)) });
    const segunda = await compact(primera, { client: new ScriptedModel([say('Resumen más corto.')]), keepRecentTokens: estimateTokens(mensajes.slice(-4)) });
    expect(segunda.filter((m) => (m.content ?? '').startsWith(SUMMARY_PREFIX))).toHaveLength(1);
    expect(segunda[1]!.content).toBe(SUMMARY_PREFIX + 'Resumen más corto.');
    // Lo único antiguo es el resumen anterior: resumirlo otra vez no ahorra nada.
    const sinGanancia = new ScriptedModel([]);
    expect(await compact(segunda, { client: sinGanancia, keepRecentTokens: estimateTokens(mensajes.slice(-4)) })).toBe(segunda);
    expect(sinGanancia.turns).toBe(0);
  });
});

describe('hito 4: ajustar al presupuesto e integrarlo en el loop', () => {
  it('hito 4: si cabe, fitToBudget devuelve el mismo array y no llama al modelo', async () => {
    const mensajes = conversacion();
    const resumidor = new ScriptedModel([]);
    const r = await fitToBudget(mensajes, estimateTokens(mensajes), { client: resumidor });
    expect(r.messages).toBe(mensajes);
    expect(r.actions).toEqual([]);
    expect(r.after).toBe(r.before);
    expect(resumidor.turns).toBe(0);
  });

  it('hito 4: si limpiar resultados antiguos alcanza, no compacta', async () => {
    const mensajes = conversacion();
    const resumidor = new ScriptedModel([]);
    const presupuesto = estimateTokens(clearOldToolResults(mensajes, 2)) + 10;
    const r = await fitToBudget(mensajes, presupuesto, { client: resumidor });
    expect(r.actions).toEqual(['clear_tool_results']);
    expect(r.before).toBe(estimateTokens(mensajes));
    expect(r.after).toBe(estimateTokens(r.messages));
    expect(r.after).toBeLessThanOrEqual(presupuesto);
    expect(resumidor.turns).toBe(0);
    expect(roles(r.messages)).toEqual(roles(mensajes));
  });

  it('hito 4: si limpiar no alcanza, compacta y queda dentro del presupuesto', async () => {
    const mensajes = conversacion();
    const resumidor = new ScriptedModel([say(RESUMEN)]);
    const r = await fitToBudget(mensajes, 500, { client: resumidor });
    expect(r.actions).toEqual(['clear_tool_results', 'compact']);
    expect(resumidor.turns).toBe(1);
    expect(r.after).toBeLessThanOrEqual(500);
    expect(r.messages[0]).toBe(mensajes[0]);
    expect(r.messages[1]!.content).toBe(SUMMARY_PREFIX + RESUMEN);
    expect(r.messages.at(-1)).toEqual(mensajes.at(-1));
    expect(paresCompletos(r.messages)).toBe(true);
  });

  it('hito 4: respeta keepLastToolResults y keepRecentTokens', async () => {
    const mensajes = conversacion();
    const r = await fitToBudget(mensajes, 500, { client: new ScriptedModel([say(RESUMEN)]), keepLastToolResults: 1, keepRecentTokens: 0 });
    expect(roles(r.messages)).toEqual(['system', 'user', 'assistant']);
    expect(r.messages.at(-1)).toEqual(mensajes.at(-1));
  });

  // Un agente que lee las cinco políticas, una por paso, y luego responde. El resumidor es otro cliente
  // para que su guion no se mezcle con el del agente.
  const guionLector = () => new ScriptedModel([...politicas.map((p) => callTool('leer_politica', { id: p.id })), say('Listo: revisé las cinco políticas.')]);

  it('hito 4: con prepareStep ninguna petición supera el presupuesto y el sistema llega idéntico', async () => {
    const PRESUPUESTO = 600;
    const modelo = guionLector();
    const resumidor = new ScriptedModel([], { fallback: say(RESUMEN) });
    const r = await runAgent({
      client: modelo,
      system: SYSTEM,
      input: 'Revisa todas las políticas y dime si hay algo que deba saber antes de comprar un molino.',
      tools: [politicaTool()],
      prepareStep: async (m) => (await fitToBudget(m, PRESUPUESTO, { client: resumidor })).messages,
    });
    expect(r.stopReason).toBe('done');
    expect(modelo.turns).toBe(6);
    expect(resumidor.turns).toBeGreaterThanOrEqual(1);
    for (const peticion of modelo.calls) {
      expect(estimateTokens(peticion.messages)).toBeLessThanOrEqual(PRESUPUESTO);
      expect(peticion.messages[0]).toEqual({ role: 'system', content: SYSTEM });
      expect(paresCompletos(peticion.messages)).toBe(true);
    }
  });

  it('hito 4: mientras el contexto cabe, cada petición solo añade mensajes a la anterior', async () => {
    const modelo = guionLector();
    await runAgent({
      client: modelo,
      system: SYSTEM,
      input: 'Revisa todas las políticas.',
      tools: [politicaTool()],
      prepareStep: async (m) => (await fitToBudget(m, 100_000, { client: new ScriptedModel([]) })).messages,
    });
    for (let i = 1; i < modelo.calls.length; i++) {
      const anterior = modelo.calls[i - 1]!.messages;
      expect(modelo.calls[i]!.messages.slice(0, anterior.length)).toEqual(anterior);
    }
  });

  it('hito 4: lo que prepareStep devuelve pasa a ser el contexto de trabajo del loop', async () => {
    const modelo = guionLector();
    const resumidor = new ScriptedModel([], { fallback: say(RESUMEN) });
    const acciones: string[][] = [];
    await runAgent({
      client: modelo,
      system: SYSTEM,
      input: 'Revisa todas las políticas.',
      tools: [politicaTool()],
      prepareStep: async (m) => {
        // Presupuesto holgado después del primer resumen: si el loop conserva el contexto compactado, no hay más resúmenes.
        const r = await fitToBudget(m, resumidor.turns === 0 ? 600 : 100_000, { client: resumidor, keepLastToolResults: 5 });
        acciones.push(r.actions);
        return r.messages;
      },
    });
    expect(acciones.filter((a) => a.includes('compact'))).toHaveLength(1);
    expect(resumidor.turns).toBe(1);
    const tras = modelo.calls.at(-1)!.messages;
    expect(tras.filter((m) => (m.content ?? '').startsWith(SUMMARY_PREFIX))).toHaveLength(1);
  });

  it('hito 4: el transcript conserva todos los mensajes originales aunque el contexto se compacte', async () => {
    const modelo = guionLector();
    const r = await runAgent({
      client: modelo,
      system: SYSTEM,
      input: 'Revisa todas las políticas.',
      tools: [politicaTool()],
      prepareStep: async (m) => (await fitToBudget(m, 600, { client: new ScriptedModel([], { fallback: say(RESUMEN) }) })).messages,
    });
    expect(r.transcript).toHaveLength(2 + 5 * 2 + 1);
    expect(resultados(r.transcript).map((m) => m.content)).toEqual(politicas.map((p) => p.texto));
    expect(r.messages.length).toBeLessThan(r.transcript.length);
    expect(estimateTokens(r.messages)).toBeLessThan(estimateTokens(r.transcript));
  });
});
