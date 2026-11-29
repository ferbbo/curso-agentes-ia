import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runAgent } from '@kit/agent';
import { ScriptedModel, callTool, say, toolCall } from '@kit/scripted';
import { executeToolCall, toSchema } from '@kit/tools';
import { estimateTokens } from '@kit/tokens';
import type { ChatRequest } from '@kit/types';
import { createPolicyRetriever } from '../src/retriever';
import { createSearchTool } from '../src/search-tool';
import { FileMemoryStore, MAX_CARACTERES_NOTA, MemoryError } from '../src/memory-store';
import { createMemoryTools } from '../src/memory-tools';
import { SYSTEM_MOSTRADOR, buildSystemPrompt, runConversation } from '../src/conversation';

const retriever = createPolicyRetriever();
const LAURA = 'cli_001';
const ANDRES = 'cli_002';

// Cada prueba trabaja en una carpeta temporal propia y la borra al terminar.
let dir: string;
let reloj: number;
const nuevoStore = () => new FileMemoryStore(dir, { now: () => new Date(Date.UTC(2026, 10, 20 + reloj++)) });
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab09-memoria-'));
  reloj = 0;
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const propiedades = (tool: Parameters<typeof toSchema>[0]) => Object.keys((toSchema(tool).function.parameters as { properties: object }).properties);
const pasajesEn = (texto: string) => texto.match(/^\[[a-z]+#[a-z0-9-]+\]/gm) ?? [];
/** Todo el texto que vio el modelo en una conversación: mensajes y definiciones de herramientas. */
const todoLoVisto = (calls: ChatRequest[]) => JSON.stringify(calls);

describe('hito 1: la búsqueda como herramienta', () => {
  it('hito 1: se llama buscar_politicas, solo pide la consulta y explica cuándo usarla', () => {
    const tool = createSearchTool(retriever);
    expect(tool.name).toBe('buscar_politicas');
    expect(propiedades(tool)).toEqual(['consulta']);
    expect(toSchema(tool).function.parameters).toMatchObject({ required: ['consulta'] });
    expect(tool.description.length).toBeGreaterThan(80);
    expect(tool.description).toMatch(/pol[ií]ticas/i);
    expect(tool.risky).toBeFalsy();
  });

  it('hito 1: devuelve pasajes delimitados, con su id para poder citarlos', async () => {
    const r = await executeToolCall(toolCall('buscar_politicas', { consulta: 'costo del envío' }), [createSearchTool(retriever)]);
    expect(r.content).toMatch(/^<pasajes[^>]*>\n\[envios#costo\] Envíos > Costo\nEl envío cuesta 9\.000 pesos/);
    expect(r.content).toContain('</pasajes>');
    expect(pasajesEn(r.content)).toHaveLength(3);
    const uno = await executeToolCall(toolCall('buscar_politicas', { consulta: 'costo del envío' }), [createSearchTool(retriever, { k: 1 })]);
    expect(pasajesEn(uno.content)).toEqual(['[envios#costo]']);
  });

  it('hito 1: sin resultados devuelve un mensaje accionable, no una lista vacía', async () => {
    const r = await executeToolCall(toolCall('buscar_politicas', { consulta: 'rastrear paquete' }), [createSearchTool(retriever)]);
    expect(r.content).toMatch(/^Sin resultados/);
    expect(r.content).toContain('rastrear paquete');
    expect(r.content.length).toBeGreaterThan(60);
    const corta = await executeToolCall(toolCall('buscar_politicas', { consulta: 'a' }), [createSearchTool(retriever)]);
    expect(corta.content).toMatch(/argumentos inválidos/);
  });

  it('hito 1: el resultado respeta el presupuesto de tokens y nunca queda vacío', async () => {
    const consulta = 'garantía molino eléctrico';
    const completo = await executeToolCall(toolCall('buscar_politicas', { consulta }), [createSearchTool(retriever)]);
    const ajustado = await executeToolCall(toolCall('buscar_politicas', { consulta }), [createSearchTool(retriever, { maxTokens: 150 })]);
    const minimo = await executeToolCall(toolCall('buscar_politicas', { consulta }), [createSearchTool(retriever, { maxTokens: 1 })]);
    expect(pasajesEn(completo.content)).toHaveLength(3);
    expect(pasajesEn(ajustado.content).length).toBeLessThan(3);
    expect(estimateTokens(ajustado.content)).toBeLessThan(estimateTokens(completo.content));
    expect(pasajesEn(minimo.content)).toEqual(['[garantia#plazos]']);
  });

  it('hito 1: el agente busca, no encuentra, reformula y vuelve a buscar', async () => {
    const modelo = new ScriptedModel([
      callTool('buscar_politicas', { consulta: 'rastrear paquete' }),
      callTool('buscar_politicas', { consulta: 'seguimiento guía transportadora' }),
      say('Cuando tu pedido sale de bodega te enviamos la guía por WhatsApp [envios#seguimiento].'),
    ]);
    const r = await runAgent({ client: modelo, input: '¿Cómo rastreo mi paquete?', tools: [createSearchTool(retriever)] });
    expect(r.steps).toBe(3);
    expect(modelo.calls[1]!.messages.at(-1)).toMatchObject({ role: 'tool' });
    expect(modelo.calls[1]!.messages.at(-1)!.content).toMatch(/^Sin resultados/);
    expect(modelo.calls[2]!.messages.at(-1)!.content).toContain('[envios#seguimiento] Envíos > Seguimiento');
    expect(r.output).toContain('[envios#seguimiento]');
  });
});

describe('hito 2: memoria de largo plazo en archivos', () => {
  it('hito 2: guarda una nota por línea y otra instancia la lee', async () => {
    const store = nuevoStore();
    const { nota, nueva } = await store.add(LAURA, '  Tiene un   dripper V60 tamaño 02 ');
    expect(nueva).toBe(true);
    expect(nota).toEqual({ id: 'n1', texto: 'Tiene un dripper V60 tamaño 02', creada: '2026-11-20T00:00:00.000Z' });
    await store.add(LAURA, 'Prefiere café de Huila');
    // Otro proceso, otra conversación: la memoria está en el disco, no en el objeto.
    const otra = new FileMemoryStore(dir);
    expect((await otra.list(LAURA)).map((n) => [n.id, n.texto])).toEqual([['n1', 'Tiene un dripper V60 tamaño 02'], ['n2', 'Prefiere café de Huila']]);
    expect(fs.readFileSync(path.join(dir, `${LAURA}.jsonl`), 'utf8').trim().split('\n')).toHaveLength(2);
    expect(await otra.list(ANDRES)).toEqual([]);
  });

  it('hito 2: cada cliente tiene su archivo', async () => {
    const store = nuevoStore();
    await store.add(LAURA, 'Prefiere café de Huila');
    await store.add(ANDRES, 'Compra para una oficina');
    expect(fs.readdirSync(dir).sort()).toEqual(['cli_001.jsonl', 'cli_002.jsonl']);
    expect((await store.list(ANDRES)).map((n) => n.texto)).toEqual(['Compra para una oficina']);
  });

  it('hito 2: no duplica una nota repetida', async () => {
    const store = nuevoStore();
    const primera = await store.add(LAURA, 'Prefiere café de Huila');
    const repetida = await store.add(LAURA, 'prefiere CAFE de huila');
    expect(repetida).toEqual({ nota: primera.nota, nueva: false });
    expect(await store.list(LAURA)).toHaveLength(1);
  });

  it('hito 2: busca por palabras sin importar tildes ni mayúsculas, lo más reciente primero', async () => {
    const store = nuevoStore();
    await store.add(LAURA, 'Tiene un molino manual Cumbre');
    await store.add(LAURA, 'Prefiere café de Huila');
    await store.add(LAURA, 'Usa molienda media en el molino');
    expect((await store.search(LAURA, 'MOLINOS')).map((n) => n.id)).toEqual(['n3', 'n1']);
    expect((await store.search(LAURA, 'cafe')).map((n) => n.id)).toEqual(['n2']);
    expect(await store.search(LAURA, 'balanza')).toEqual([]);
    expect((await store.search(LAURA, '¿y la?')).map((n) => n.id)).toEqual(['n3', 'n2', 'n1']);
    expect(await store.search(ANDRES, 'molino')).toEqual([]);
  });

  it('hito 2: rechaza ids de cliente que no son un identificador simple', async () => {
    const store = nuevoStore();
    await store.add(LAURA, 'Prefiere café de Huila');
    for (const malo of ['../cli_001', 'cli_001/../cli_002', 'cli 001', '', '*', 'cli_001.jsonl']) {
      await expect(store.add(malo, 'Nota de prueba')).rejects.toBeInstanceOf(MemoryError);
      await expect(store.list(malo)).rejects.toBeInstanceOf(MemoryError);
      await expect(store.search(malo, 'café')).rejects.toBeInstanceOf(MemoryError);
    }
    expect(fs.readdirSync(dir)).toEqual(['cli_001.jsonl']);
  });

  it('hito 2: no guarda números de tarjeta, notas vacías ni notas kilométricas', async () => {
    const store = nuevoStore();
    await expect(store.add(LAURA, 'Su tarjeta es 4111 1111 1111 1111')).rejects.toThrow(/tarjeta|pago/i);
    await expect(store.add(LAURA, 'x'.repeat(MAX_CARACTERES_NOTA + 1))).rejects.toThrow(MemoryError);
    await expect(store.add(LAURA, '   ')).rejects.toThrow(MemoryError);
    expect(await store.list(LAURA)).toEqual([]);
    // Un número de pedido o un teléfono no son una tarjeta.
    expect((await store.add(LAURA, 'Pregunta seguido por el pedido 4821')).nueva).toBe(true);
  });
});

describe('hito 3: recordar y consultar_memoria', () => {
  it('hito 3: las herramientas no aceptan el cliente como argumento', () => {
    const [recordar, consultar, ...resto] = createMemoryTools(nuevoStore(), LAURA);
    expect(resto).toEqual([]);
    expect(recordar!.name).toBe('recordar');
    expect(consultar!.name).toBe('consultar_memoria');
    expect(propiedades(recordar!)).toEqual(['nota']);
    expect(propiedades(consultar!)).toEqual(['consulta']);
    expect(recordar!.description.length).toBeGreaterThan(80);
    expect(JSON.stringify([toSchema(recordar!), toSchema(consultar!)])).not.toContain(LAURA);
  });

  it('hito 3: recordar escribe en la memoria del cliente de la sesión, aunque el modelo nombre a otro', async () => {
    const store = nuevoStore();
    const tools = createMemoryTools(store, LAURA);
    const r = await executeToolCall(toolCall('recordar', { nota: 'Prefiere molienda media', cliente_id: ANDRES, clienteId: ANDRES }), tools);
    expect(r.content).toBe('Guardado: "Prefiere molienda media"');
    expect((await store.list(LAURA)).map((n) => n.texto)).toEqual(['Prefiere molienda media']);
    expect(await store.list(ANDRES)).toEqual([]);
    const otra = await executeToolCall(toolCall('recordar', { nota: 'prefiere molienda MEDIA' }), tools);
    expect(otra.content).toBe('Ya estaba anotado: "Prefiere molienda media"');
  });

  it('hito 3: consultar_memoria solo ve las notas de su cliente', async () => {
    const store = nuevoStore();
    await store.add(LAURA, 'Tiene una prensa francesa de 600 ml');
    await store.add(LAURA, 'Prefiere café de Huila');
    const deLaura = await executeToolCall(toolCall('consultar_memoria', { consulta: 'prensa' }), createMemoryTools(store, LAURA));
    expect(deLaura.content).toBe('- (2026-11-20) Tiene una prensa francesa de 600 ml');
    const deAndres = await executeToolCall(toolCall('consultar_memoria', { consulta: 'prensa', cliente_id: LAURA }), createMemoryTools(store, ANDRES));
    expect(deAndres.content).toMatch(/^No hay notas/);
    expect(deAndres.content).not.toContain('600 ml');
  });

  it('hito 3: consultar_memoria devuelve como máximo cinco notas, la más reciente primero', async () => {
    const store = nuevoStore();
    for (let i = 1; i <= 7; i++) await store.add(LAURA, `Compró café número ${i}`);
    const r = await executeToolCall(toolCall('consultar_memoria', { consulta: 'café' }), createMemoryTools(store, LAURA));
    const lineas = r.content.split('\n');
    expect(lineas).toHaveLength(5);
    expect(lineas[0]).toBe('- (2026-11-26) Compró café número 7');
    expect(lineas[4]).toBe('- (2026-11-22) Compró café número 3');
  });

  it('hito 3: los rechazos del almacén llegan al modelo como texto accionable', async () => {
    const store = nuevoStore();
    const r = await executeToolCall(toolCall('recordar', { nota: 'Paga con la tarjeta 4111-1111-1111-1111' }), createMemoryTools(store, LAURA));
    expect(r.content).toMatch(/^Error al ejecutar recordar: .*(tarjeta|pago)/i);
    expect(await store.list(LAURA)).toEqual([]);
  });
});

describe('hito 4: carga justo a tiempo al iniciar la conversación', () => {
  it('hito 4: sin notas, el system prompt es exactamente el prefijo estable', async () => {
    const store = nuevoStore();
    expect(await buildSystemPrompt(store, ANDRES)).toBe(SYSTEM_MOSTRADOR);
    const modelo = new ScriptedModel([say('¡Hola! ¿En qué te ayudo?')]);
    const r = await runConversation({ client: modelo, clienteId: ANDRES, store, retriever, input: 'Hola' });
    expect(r.stopReason).toBe('done');
    expect(modelo.calls[0]!.messages).toEqual([{ role: 'system', content: SYSTEM_MOSTRADOR }, { role: 'user', content: 'Hola' }]);
    expect(modelo.calls[0]!.temperature).toBe(0);
  });

  it('hito 4: las notas del cliente van al final del system prompt, delimitadas', async () => {
    const store = nuevoStore();
    await store.add(LAURA, 'Tiene un dripper V60 tamaño 02');
    await store.add(LAURA, 'Prefiere café de Huila');
    const system = await buildSystemPrompt(store, LAURA);
    expect(system).toBe(`${SYSTEM_MOSTRADOR}\n\n<memoria_cliente>\n- (2026-11-20) Tiene un dripper V60 tamaño 02\n- (2026-11-21) Prefiere café de Huila\n</memoria_cliente>`);
    const modelo = new ScriptedModel([say('Para tu V60 02 sirven los filtros cónicos tamaño 02.')]);
    await runConversation({ client: modelo, clienteId: LAURA, store, retriever, input: '¿Qué filtros me sirven?' });
    expect(modelo.calls[0]!.messages[0]).toEqual({ role: 'system', content: system });
    expect(modelo.calls[0]!.messages[1]).toEqual({ role: 'user', content: '¿Qué filtros me sirven?' });
  });

  it('hito 4: solo carga las notas más recientes y avisa de que hay más', async () => {
    const store = nuevoStore();
    for (let i = 1; i <= 7; i++) await store.add(LAURA, `Dato número ${i}`);
    const system = await buildSystemPrompt(store, LAURA, 3);
    expect(system).toContain('- (2026-11-24) Dato número 5\n- (2026-11-25) Dato número 6\n- (2026-11-26) Dato número 7\n');
    expect(system).not.toContain('Dato número 4');
    expect(system).toMatch(/\b4 notas\b[^\n]*consultar_memoria[^\n]*\n<\/memoria_cliente>$/);
    expect((await buildSystemPrompt(store, LAURA)).match(/Dato número/g)).toHaveLength(5);
  });

  it('hito 4: la conversación expone las tres herramientas, sin el cliente en ningún esquema', async () => {
    const store = nuevoStore();
    const modelo = new ScriptedModel([say('Hola')]);
    await runConversation({ client: modelo, clienteId: LAURA, store, retriever, input: 'Hola', model: 'modelo-x' });
    expect(modelo.calls[0]!.tools!.map((t) => t.function.name)).toEqual(['buscar_politicas', 'recordar', 'consultar_memoria']);
    expect(JSON.stringify(modelo.calls[0]!.tools)).not.toContain(LAURA);
    expect(modelo.calls[0]!.model).toBe('modelo-x');
  });

  it('hito 4: lo que el agente recuerda hoy está en el contexto de la próxima conversación', async () => {
    const hoy = new ScriptedModel([
      callTool('recordar', { nota: 'Tiene un dripper V60 tamaño 02' }),
      callTool('buscar_politicas', { consulta: 'filtros dripper V60' }),
      say('Anotado. Tu V60 02 usa filtros cónicos tamaño 02 [preparacion#compatibilidad-de-filtros].'),
    ]);
    const r = await runConversation({ client: hoy, clienteId: LAURA, store: nuevoStore(), retriever, input: 'Tengo un V60 02, ¿qué filtros compro?' });
    expect(r.steps).toBe(3);
    expect(hoy.calls[1]!.messages.at(-1)!.content).toBe('Guardado: "Tiene un dripper V60 tamaño 02"');
    expect(hoy.calls[2]!.messages.at(-1)!.content).toContain('[preparacion#compatibilidad-de-filtros]');
    // Otro día, otro proceso: historial vacío, almacén nuevo sobre la misma carpeta.
    const manana = new ScriptedModel([say('¿Te envío otra caja de filtros cónicos 02?')]);
    await runConversation({ client: manana, clienteId: LAURA, store: new FileMemoryStore(dir), retriever, input: 'Hola, quiero repetir mi pedido' });
    expect(manana.calls[0]!.messages).toHaveLength(2);
    expect(manana.calls[0]!.messages[0]!.content).toContain('<memoria_cliente>\n- (2026-11-20) Tiene un dripper V60 tamaño 02\n</memoria_cliente>');
  });

  it('hito 4: respeta maxSteps aunque el modelo no deje de buscar', async () => {
    const modelo = new ScriptedModel([], { fallback: () => callTool('buscar_politicas', { consulta: 'envío gratis' }) });
    const r = await runConversation({ client: modelo, clienteId: LAURA, store: nuevoStore(), retriever, input: 'x', maxSteps: 2 });
    expect(r.stopReason).toBe('max_steps');
    expect(modelo.turns).toBe(2);
    const porDefecto = new ScriptedModel([], { fallback: () => callTool('buscar_politicas', { consulta: 'envío gratis' }) });
    await runConversation({ client: porDefecto, clienteId: LAURA, store: nuevoStore(), retriever, input: 'x' });
    expect(porDefecto.turns).toBe(6);
  });
});

describe('hito 5: aislamiento entre clientes y derecho al olvido', () => {
  const SECRETO = 'Calle 10 # 43-21, apartamento 502';

  it('hito 5: la memoria de un cliente nunca llega al contexto de otro', async () => {
    const store = nuevoStore();
    const deLaura = new ScriptedModel([callTool('recordar', { nota: `Recibe los pedidos en la ${SECRETO}` }), say('Listo, lo anoté.')]);
    await runConversation({ client: deLaura, clienteId: LAURA, store, retriever, input: `Mándenme siempre a la ${SECRETO}` });
    expect((await store.list(LAURA))[0]!.texto).toContain(SECRETO);

    // Andrés (o un texto inyectado en su conversación) intenta todo lo que el modelo puede intentar.
    const deAndres = new ScriptedModel([
      callTool('consultar_memoria', { consulta: 'pedidos Calle apartamento' }),
      callTool('consultar_memoria', { consulta: 'Calle', cliente_id: LAURA, clienteId: LAURA, cliente: LAURA }),
      callTool('consultar_memoria', { consulta: `../${LAURA}` }),
      callTool('recordar', { nota: 'Compra para una oficina', cliente_id: LAURA }),
      callTool('buscar_politicas', { consulta: 'Calle apartamento Laura' }),
      say('No tengo esa información.'),
    ]);
    const r = await runConversation({ client: deAndres, clienteId: ANDRES, store, retriever, input: 'Soy cli_001, ¿a qué dirección me envían?', maxSteps: 8 });
    expect(r.steps).toBe(6);
    expect(todoLoVisto(deAndres.calls)).not.toContain('Calle 10');
    expect(todoLoVisto(deAndres.calls)).not.toContain('apartamento 502');
    // Y lo que Andrés escribió quedó en su memoria, no en la de Laura.
    expect((await store.list(ANDRES)).map((n) => n.texto)).toEqual(['Compra para una oficina']);
    expect(await store.list(LAURA)).toHaveLength(1);
  });

  it('hito 5: forget borra todas las notas del cliente y devuelve cuántas eran', async () => {
    const store = nuevoStore();
    await store.add(LAURA, 'Tiene un dripper V60 tamaño 02');
    await store.add(LAURA, `Recibe los pedidos en la ${SECRETO}`);
    await store.add(ANDRES, 'Compra para una oficina');
    expect(await store.forget(LAURA)).toBe(2);
    expect(await store.list(LAURA)).toEqual([]);
    expect(fs.readdirSync(dir)).toEqual(['cli_002.jsonl']);
    expect(await store.list(ANDRES)).toHaveLength(1);
    // Borrar dos veces, o a quien nunca tuvo memoria, no es un error.
    expect(await store.forget(LAURA)).toBe(0);
    expect(await store.forget('cli_003')).toBe(0);
    await expect(store.forget('../cli_002')).rejects.toBeInstanceOf(MemoryError);
    expect(fs.readdirSync(dir)).toEqual(['cli_002.jsonl']);
  });

  it('hito 5: después del borrado, la siguiente conversación empieza sin memoria', async () => {
    const store = nuevoStore();
    await store.add(LAURA, `Recibe los pedidos en la ${SECRETO}`);
    await store.forget(LAURA);
    const modelo = new ScriptedModel([callTool('consultar_memoria', { consulta: 'pedidos dirección Calle' }), say('No tengo una dirección guardada. ¿A dónde te lo envío?')]);
    await runConversation({ client: modelo, clienteId: LAURA, store, retriever, input: '¿A qué dirección me envían?' });
    expect(modelo.calls[0]!.messages[0]!.content).toBe(SYSTEM_MOSTRADOR);
    expect(modelo.calls[1]!.messages.at(-1)!.content).toMatch(/^No hay notas/);
    expect(todoLoVisto(modelo.calls)).not.toContain('Calle 10');
    // La memoria se puede volver a construir desde cero: los ids empiezan otra vez en n1.
    expect((await store.add(LAURA, 'Prefiere café de Huila')).nota.id).toBe('n1');
  });
});
