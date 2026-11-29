import { afterAll, describe, expect, it } from 'vitest';
import { ScriptedModel, say } from '@kit/scripted';
import { cargarPoliticas, type Documento } from '@kit/fixtures/politicas';
import { estimateTokens } from '@kit/tokens';
import { chunkDocument, chunkDocuments } from '../src/chunker';
import { openDb, type Db } from '../src/db';
import { HashEmbedder } from '../src/embedder';
import { indexChunks } from '../src/indexer';
import { rrf, searchHybrid, searchText, searchVector } from '../src/search';
import { ABSTENCION, SIN_RESPUESTA, answer, buildMessages } from '../src/answer';
import { evaluate, recallAtK, reciprocalRank } from '../src/eval';
import { GOLDEN, SIN_RESPUESTA_EN_EL_CORPUS } from '../src/golden';
import type { Chunk, Embedder, Hit } from '../src/types';

const docs = cargarPoliticas();
const doc = (id: string) => docs.find((d) => d.id === id)!;

/** Embedder determinista que además anota cómo lo llamaron. */
class EmbedderEspia implements Embedder {
  private readonly real = new HashEmbedder();
  readonly dimensions = this.real.dimensions;
  readonly llamadas: Array<{ textos: string[]; kind: 'query' | 'passage' }> = [];
  async embed(textos: string[], kind: 'query' | 'passage'): Promise<number[][]> {
    this.llamadas.push({ textos: [...textos], kind });
    return this.real.embed(textos);
  }
}

// Una sola base para todo el archivo: abrir Postgres embebido tarda cerca de un segundo.
const embedder = new EmbedderEspia();
let dbPromesa: Promise<Db> | null = null;
const base = (): Promise<Db> => (dbPromesa ??= openDb(embedder.dimensions));
let indicePromesa: Promise<Db> | null = null;
/** La base con las cinco políticas indexadas por tu código de los hitos 1 y 2. */
const indice = (): Promise<Db> =>
  (indicePromesa ??= (async () => {
    const db = await base();
    await indexChunks(db, embedder, chunkDocuments(docs));
    return db;
  })());
const contar = async (db: Db, where = 'true'): Promise<number> => (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM chunks WHERE ${where}`)).rows[0]!.n;

afterAll(async () => {
  if (dbPromesa) await (await dbPromesa).close();
});

describe('hito 1: chunking por estructura', () => {
  it('hito 1: una sección por encabezado, con la intro antes del primer ##', () => {
    const chunks = chunkDocument(doc('envios'));
    expect(chunks.map((c) => c.id)).toEqual(['envios#intro', 'envios#tiempos-de-entrega', 'envios#costo', 'envios#seguimiento', 'envios#cambios-de-direccion']);
    expect(chunks.map((c) => c.posicion)).toEqual([0, 1, 2, 3, 4]);
    expect(chunks.every((c) => c.seccionId === c.id)).toBe(true);
  });

  it('hito 1: cada chunk lleva metadata y la ruta de encabezados en el contenido', () => {
    const [intro, , costo] = chunkDocument(doc('envios'));
    expect(costo).toMatchObject({ docId: 'envios', titulo: 'Envíos', seccion: 'Costo', seccionId: 'envios#costo' });
    expect(costo!.texto).toMatch(/^El envío cuesta 9\.000 pesos/);
    expect(costo!.texto).not.toMatch(/^#/m);
    expect(costo!.contenido).toBe(`Envíos > Costo\n${costo!.texto}`);
    expect(intro).toMatchObject({ seccion: 'Envíos', seccionId: 'envios#intro' });
    expect(intro!.contenido).toBe(`Envíos\n${intro!.texto}`);
    expect(intro!.texto).not.toContain('# Envíos');
  });

  it('hito 1: una sección larga se parte por párrafos sin cortar ninguno', () => {
    const parrafos = ['Uno. '.repeat(30).trim(), 'Dos. '.repeat(30).trim(), 'Tres. '.repeat(30).trim()];
    const largo: Documento = { id: 'manual', titulo: 'Manual', texto: `# Manual\n\n## Uso diario\n\n${parrafos.join('\n\n')}\n\n## Vacía\n\n## Limpieza\n\nCorto.\n` };
    const chunks = chunkDocument(largo, { maxTokens: 80 });
    expect(chunks.map((c) => c.id)).toEqual(['manual#uso-diario', 'manual#uso-diario:2', 'manual#limpieza']);
    expect(chunks.map((c) => c.seccionId)).toEqual(['manual#uso-diario', 'manual#uso-diario', 'manual#limpieza']);
    expect(chunks[0]!.texto).toBe(`${parrafos[0]}\n\n${parrafos[1]}`);
    expect(chunks[1]!.texto).toBe(parrafos[2]);
    expect(chunks[1]!.contenido.startsWith('Manual > Uso diario\n')).toBe(true);
    expect(chunks.map((c) => c.posicion)).toEqual([0, 1, 2]);
  });

  it('hito 1: las cinco políticas dan 22 chunks con ids únicos y dentro del presupuesto', () => {
    const chunks = chunkDocuments(docs);
    expect(chunks).toHaveLength(22);
    expect(new Set(chunks.map((c) => c.id)).size).toBe(22);
    expect(Math.max(...chunks.map((c) => estimateTokens(c.texto)))).toBeLessThanOrEqual(200);
    for (const g of GOLDEN) for (const id of g.esperados) expect(chunks.map((c) => c.seccionId)).toContain(id);
  });
});

describe('hito 2: indexar vector y texto', () => {
  it('hito 2: indexa una fila por chunk con su vector y su tsvector', async () => {
    const db = await indice();
    expect(await contar(db)).toBe(22);
    expect(await contar(db, `vector_dims(embedding) = ${embedder.dimensions}`)).toBe(22);
    // «envíos» y «envío» comparten raíz en la configuración spanish.
    expect(await contar(db, `tsv @@ to_tsquery('spanish', 'envíos')`)).toBeGreaterThanOrEqual(5);
    // Un solo lote para todo el corpus, pedido como documento («passage»), no como consulta.
    expect(embedder.llamadas[0]).toEqual({ textos: chunkDocuments(docs).map((c) => c.contenido), kind: 'passage' });
  });

  it('hito 2: reindexar no duplica filas y actualiza el contenido', async () => {
    const db = await indice();
    const chunks = chunkDocument(doc('pagos'));
    const editado = chunks.map((c) => (c.id === 'pagos#precios' ? { ...c, contenido: `${c.contenido} Los precios pueden cambiar sin previo aviso.` } : c));
    expect(await indexChunks(db, embedder, editado)).toBe(chunks.length);
    expect(await contar(db)).toBe(22);
    expect(await contar(db, `id = 'pagos#precios' AND contenido LIKE '%previo aviso%'`)).toBe(1);
    expect(await contar(db, `id = 'pagos#precios' AND tsv @@ to_tsquery('spanish', 'aviso')`)).toBe(1);
    await indexChunks(db, embedder, chunks);
    expect(await contar(db, `contenido LIKE '%previo aviso%'`)).toBe(0);
  });

  it('hito 2: al reindexar un documento desaparecen los chunks que ya no existen', async () => {
    const db = await indice();
    const temporal: Documento = { id: 'temporal', titulo: 'Temporal', texto: '# Temporal\n\n## Uno\n\nPrimera sección.\n\n## Dos\n\nSegunda sección.\n' };
    await indexChunks(db, embedder, chunkDocument(temporal));
    expect(await contar(db, `doc_id = 'temporal'`)).toBe(2);
    await indexChunks(db, embedder, chunkDocument({ ...temporal, texto: '# Temporal\n\n## Uno\n\nPrimera sección.\n' }));
    expect(await contar(db, `doc_id = 'temporal'`)).toBe(1);
    expect(await contar(db, `doc_id <> 'temporal'`)).toBe(22);
    await db.query(`DELETE FROM chunks WHERE doc_id = 'temporal'`);
  });

  it('hito 2: si el embedder falla, la tabla queda como estaba', async () => {
    const db = await indice();
    const roto: Embedder = { dimensions: embedder.dimensions, embed: async (textos) => textos.map((_, i) => (i === 0 ? new Array<number>(embedder.dimensions).fill(0.1) : [1, 2, 3])) };
    const nuevo: Documento = { id: 'roto', titulo: 'Roto', texto: '# Roto\n\n## A\n\nTexto a.\n\n## B\n\nTexto b.\n' };
    await expect(indexChunks(db, roto, chunkDocument(nuevo))).rejects.toThrow();
    expect(await contar(db, `doc_id = 'roto'`)).toBe(0);
    expect(await contar(db)).toBe(22);
  });
});

describe('hito 3: búsqueda vectorial, de texto e híbrida', () => {
  it('hito 3: rrf premia lo que aparece arriba en varias listas', () => {
    const fusion = rrf([['a', 'b', 'c'], ['c', 'a', 'd']]);
    expect(fusion.map((f) => f.id)).toEqual(['a', 'c', 'b', 'd']);
    expect(fusion[0]!.score).toBeCloseTo(1 / 61 + 1 / 62, 10);
    expect(fusion[3]!.score).toBeCloseTo(1 / 63, 10);
  });

  it('hito 3: rrf acepta otra constante, listas vacías y desempata por id', () => {
    expect(rrf([[], ['x']], 10)).toEqual([{ id: 'x', score: 1 / 11 }]);
    expect(rrf([['z'], ['m']]).map((f) => f.id)).toEqual(['m', 'z']);
    expect(rrf([])).toEqual([]);
  });

  it('hito 3: la búsqueda vectorial ordena por similitud coseno y pide el embedding como consulta', async () => {
    const db = await indice();
    const hits = await searchVector(db, embedder, '¿Los precios ya incluyen el IVA?', 3);
    expect(hits).toHaveLength(3);
    expect(hits[0]!.chunk.id).toBe('pagos#precios');
    expect(hits[0]!.chunk).toMatchObject({ docId: 'pagos', seccionId: 'pagos#precios', seccion: 'Precios', titulo: 'Medios de pago' });
    const sims = hits.map((h) => h.similitud!);
    expect(sims.every((s) => s > 0 && s <= 1)).toBe(true);
    expect([...sims].sort((a, b) => b - a)).toEqual(sims);
    expect(embedder.llamadas.at(-1)).toEqual({ textos: ['¿Los precios ya incluyen el IVA?'], kind: 'query' });
  });

  it('hito 3: la búsqueda de texto une los términos con OR y aplica stemming en español', async () => {
    const db = await indice();
    // «vale» y «Bogotá» no están en la sección de costo: con AND esta consulta no devuelve nada.
    const hits = await searchText(db, '¿Cuánto vale el envío a Bogotá?', 3);
    expect(hits[0]!.chunk.id).toBe('envios#costo');
    expect(hits[0]!.similitud).toBeUndefined();
    expect(hits.map((h) => h.score)).toEqual([...hits.map((h) => h.score)].sort((a, b) => b - a));
    // «reembolsar» no aparece en ningún documento; «reembolso» y «reembolsos», sí.
    expect((await searchText(db, 'reembolsar', 10)).map((h) => h.chunk.docId)).toContain('devoluciones');
    expect(await searchText(db, '¿y de la a el?', 5)).toEqual([]);
  });

  it('hito 3: sin tilde, la búsqueda de texto falla y la vectorial no', async () => {
    const db = await indice();
    expect(await searchText(db, 'garantia', 5)).toEqual([]);
    expect((await searchVector(db, embedder, 'garantia', 3)).every((h) => h.chunk.docId === 'garantia')).toBe(true);
    // La híbrida no pierde lo que solo encontró una de las dos.
    expect((await searchHybrid(db, embedder, 'garantia', 3)).every((h) => h.chunk.docId === 'garantia')).toBe(true);
  });

  it('hito 3: la búsqueda híbrida fusiona con RRF, no repite chunks y conserva la similitud', async () => {
    const db = await indice();
    const hits = await searchHybrid(db, embedder, 'No alcancé a pagar ayer, ¿mi pedido se cancela solo?', 4);
    expect(hits).toHaveLength(4);
    expect(new Set(hits.map((h) => h.chunk.id)).size).toBe(4);
    expect(hits.map((h) => h.chunk.id)).toContain('pagos#pedidos-pendientes-de-pago');
    expect(hits.map((h) => h.score)).toEqual([...hits.map((h) => h.score)].sort((a, b) => b - a));
    // El primero salió en las dos listas: su puntaje supera lo máximo que da una sola (1/61).
    expect(hits[0]!.score).toBeGreaterThan(1 / 61);
    expect(hits[0]!.score).toBeLessThanOrEqual(2 / 61);
    expect(hits.every((h) => typeof h.similitud === 'number')).toBe(true);
  });
});

describe('hito 4: respuesta con citas y abstención', () => {
  const chunk = (seccionId: string, contenido: string): Chunk => ({ id: seccionId, docId: seccionId.split('#')[0]!, seccionId, titulo: 't', seccion: 's', posicion: 0, texto: contenido, contenido });
  const fuentes: Hit[] = [
    { chunk: chunk('envios#costo', 'Envíos > Costo\nEl envío cuesta 14.000 pesos en el resto del país.'), score: 0.03, similitud: 0.52 },
    { chunk: chunk('envios#tiempos-de-entrega', 'Envíos > Tiempos de entrega\nCiudades principales: 2 a 4 días hábiles.'), score: 0.02, similitud: 0.31 },
  ];
  const buscar = async () => fuentes;

  it('hito 4: el prompt lleva las fuentes numeradas y delimitadas, y la pregunta', () => {
    const [system, user, ...resto] = buildMessages('¿Cuánto vale el envío a Bogotá?', fuentes);
    expect(resto).toEqual([]);
    expect(system).toMatchObject({ role: 'system' });
    expect(system!.content).toContain(SIN_RESPUESTA);
    expect(user!.role).toBe('user');
    expect(user!.content).toContain('<fuente n="1" id="envios#costo">\nEnvíos > Costo\nEl envío cuesta 14.000 pesos en el resto del país.\n</fuente>');
    expect(user!.content).toContain('<fuente n="2" id="envios#tiempos-de-entrega">');
    expect(user!.content).toMatch(/<fuentes>[\s\S]+<\/fuentes>\s+Pregunta: ¿Cuánto vale el envío a Bogotá\?$/);
    // El system no cambia con la pregunta: es el prefijo estable.
    expect(buildMessages('otra', [])[0]).toEqual(system);
  });

  it('hito 4: devuelve el texto y las citas que el modelo usó', async () => {
    const modelo = new ScriptedModel([say('El envío a Bogotá cuesta 14.000 pesos [1] y tarda de 2 a 4 días hábiles [2]. Es el mismo precio en todo el país fuera de Medellín [1].')]);
    const r = await answer('¿Cuánto vale el envío a Bogotá?', { client: modelo, search: buscar });
    expect(r.abstuvo).toBe(false);
    expect(r.motivo).toBeUndefined();
    expect(r.texto).toContain('14.000 pesos [1]');
    expect(r.citas.map((c) => c.seccionId)).toEqual(['envios#costo', 'envios#tiempos-de-entrega']);
    expect(r.fuentes).toEqual(fuentes);
    expect(modelo.turns).toBe(1);
    expect(modelo.last.temperature).toBe(0);
    expect(modelo.last.messages).toEqual(buildMessages('¿Cuánto vale el envío a Bogotá?', fuentes));
  });

  it('hito 4: sin evidencia se abstiene sin llamar al modelo', async () => {
    const modelo = new ScriptedModel([]);
    const debiles: Hit[] = fuentes.map((h) => ({ ...h, similitud: 0.12 }));
    const r = await answer('¿Qué opinas del partido de anoche?', { client: modelo, search: async () => debiles });
    expect(r).toMatchObject({ abstuvo: true, motivo: 'sin_evidencia', texto: ABSTENCION, citas: [] });
    expect(r.fuentes).toEqual(debiles);
    expect(modelo.turns).toBe(0);
    expect((await answer('x', { client: modelo, search: async () => [] })).motivo).toBe('sin_evidencia');
    // El umbral es un parámetro: con uno más bajo, la misma evidencia sí llega al modelo.
    const permisivo = new ScriptedModel([say(SIN_RESPUESTA)]);
    await answer('x', { client: permisivo, search: async () => debiles, minSimilarity: 0.1 });
    expect(permisivo.turns).toBe(1);
  });

  it('hito 4: si el modelo responde SIN_RESPUESTA, se abstiene', async () => {
    const modelo = new ScriptedModel([say(`${SIN_RESPUESTA}`), say('')]);
    const r = await answer('¿Hacen envíos el mismo día en Bogotá?', { client: modelo, search: buscar });
    expect(r).toMatchObject({ abstuvo: true, motivo: 'modelo', texto: ABSTENCION, citas: [] });
    expect((await answer('otra', { client: modelo, search: buscar })).motivo).toBe('modelo');
  });

  it('hito 4: las citas inventadas se borran y una respuesta sin citas válidas no se entrega', async () => {
    const modelo = new ScriptedModel([say('Cuesta 14.000 pesos [1] y llega mañana mismo [7].'), say('El envío siempre es gratis [9].'), say('El envío siempre es gratis.')]);
    const mixta = await answer('p', { client: modelo, search: buscar });
    expect(mixta.abstuvo).toBe(false);
    expect(mixta.texto).toContain('Cuesta 14.000 pesos [1] y llega mañana mismo');
    expect(mixta.texto).not.toContain('[7]');
    expect(mixta.citas.map((c) => c.seccionId)).toEqual(['envios#costo']);
    expect(await answer('p', { client: modelo, search: buscar })).toMatchObject({ abstuvo: true, motivo: 'sin_citas', texto: ABSTENCION });
    expect(await answer('p', { client: modelo, search: buscar })).toMatchObject({ abstuvo: true, motivo: 'sin_citas' });
  });

  it('hito 4: de punta a punta con tu búsqueda híbrida', async () => {
    const db = await indice();
    const search = (q: string, k: number) => searchHybrid(db, embedder, q, k);
    const modelo = new ScriptedModel([say('Tienes 10 días calendario desde la entrega [1].')]);
    const r = await answer('¿Cuántos días tengo para devolver un producto?', { client: modelo, search });
    expect(r.citas[0]!.seccionId).toBe('devoluciones#derecho-de-retracto');
    expect(modelo.last.messages[1]!.content).toContain('Tienes 10 días calendario desde la entrega');
    const fuera = await answer(SIN_RESPUESTA_EN_EL_CORPUS.at(-1)!, { client: modelo, search });
    expect(fuera).toMatchObject({ abstuvo: true, motivo: 'sin_evidencia' });
    expect(modelo.turns).toBe(1);
  });
});

describe('hito 5: eval de recuperación', () => {
  it('hito 5: recall@k cuenta los esperados que aparecen entre los k primeros', () => {
    expect(recallAtK(['a', 'b', 'c'], ['c'], 2)).toBe(0);
    expect(recallAtK(['a', 'b', 'c'], ['c'], 3)).toBe(1);
    expect(recallAtK(['a', 'b'], ['a', 'z'], 2)).toBe(0.5);
    expect(recallAtK([], ['a'], 5)).toBe(0);
    expect(recallAtK(['a'], [], 5)).toBe(0);
  });

  it('hito 5: reciprocal rank es 1 / posición del primer acierto', () => {
    expect(reciprocalRank(['a', 'b', 'c'], ['a'])).toBe(1);
    expect(reciprocalRank(['a', 'b', 'c'], ['c', 'b'])).toBe(1 / 2);
    expect(reciprocalRank(['a', 'b', 'c'], ['z'])).toBe(0);
  });

  it('hito 5: evaluate promedia por caso y evalúa contra secciones, no contra chunks', async () => {
    const hit = (id: string, seccionId = id): Hit => ({ chunk: { id, docId: 'd', seccionId, titulo: '', seccion: '', posicion: 0, texto: '', contenido: '' }, score: 1 });
    const respuestas: Record<string, Hit[]> = {
      uno: [hit('d#a'), hit('d#b')],
      dos: [hit('d#x'), hit('d#x:2', 'd#x'), hit('d#b')],
      tres: [hit('d#x'), hit('d#y')],
    };
    const pedidos: Array<[string, number]> = [];
    const informe = await evaluate(
      [{ pregunta: 'uno', esperados: ['d#a'] }, { pregunta: 'dos', esperados: ['d#b'] }, { pregunta: 'tres', esperados: ['d#z'] }],
      async (q, k) => (pedidos.push([q, k]), respuestas[q]!),
      3,
    );
    expect(pedidos).toEqual([['uno', 3], ['dos', 3], ['tres', 3]]);
    expect(informe.k).toBe(3);
    expect(informe.casos[1]).toMatchObject({ pregunta: 'dos', recuperados: ['d#x', 'd#b'], recall: 1, rr: 1 / 2 });
    expect(informe.casos[2]).toMatchObject({ recall: 0, rr: 0 });
    expect(informe.recall).toBeCloseTo(2 / 3, 10);
    expect(informe.mrr).toBeCloseTo((1 + 1 / 2 + 0) / 3, 10);
    expect(await evaluate([], async () => [], 3)).toMatchObject({ recall: 0, mrr: 0, casos: [] });
  });

  it('hito 5: tu búsqueda híbrida pasa el umbral en el conjunto dorado', async () => {
    const db = await indice();
    const hibrida = await evaluate(GOLDEN, (q, k) => searchHybrid(db, embedder, q, k), 3);
    const vectorial = await evaluate(GOLDEN, (q, k) => searchVector(db, embedder, q, k), 3);
    const texto = await evaluate(GOLDEN, (q, k) => searchText(db, q, k), 3);
    expect(hibrida.casos).toHaveLength(GOLDEN.length);
    expect(hibrida.recall).toBeGreaterThanOrEqual(0.85);
    expect(hibrida.mrr).toBeGreaterThanOrEqual(0.8);
    // En este corpus y con este embedder, fusionar no empeora a ninguna de las dos búsquedas por separado.
    expect(hibrida.mrr).toBeGreaterThanOrEqual(Math.max(vectorial.mrr, texto.mrr) - 0.02);
  });
});
