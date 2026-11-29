// Datos de «Café Altura», la tienda ficticia del proyecto Mostrador.
// Todo es inventado para el curso: productos, clientes, pedidos y políticas.
// `createStore()` devuelve una copia en memoria nueva en cada llamada, para que las pruebas no se contaminen.

export interface Product {
  sku: string;
  nombre: string;
  categoria: 'cafe' | 'molinos' | 'metodos' | 'filtros' | 'accesorios';
  precio: number; // COP
  stock: number;
  descripcion: string;
  etiquetas: string[];
}

export type OrderStatus = 'pendiente_pago' | 'preparando' | 'en_transito' | 'entregado' | 'cancelado';

export interface Order {
  id: string;
  clienteId: string;
  estado: OrderStatus;
  creado: string; // ISO
  entregaEstimada: string | null;
  entregado: string | null;
  items: Array<{ sku: string; cantidad: number; precioUnitario: number }>;
  total: number;
  transportadora: string | null;
  guia: string | null;
}

export interface Customer {
  id: string;
  nombre: string;
  telefono: string;
  ciudad: string;
  desde: string;
}

export interface Refund {
  id: string;
  pedidoId: string;
  monto: number;
  motivo: string;
}

/** Fecha «actual» fija para que los ejemplos y las pruebas sean reproducibles. */
export const HOY = '2026-12-01';

const PRODUCTOS: Product[] = [
  { sku: 'CAF-HUI-340', nombre: 'Café Huila lavado 340 g', categoria: 'cafe', precio: 42000, stock: 38, descripcion: 'Origen Pitalito, Huila. Proceso lavado, tueste medio. Notas de panela, mandarina y cacao.', etiquetas: ['grano', 'filtrado', 'suave'] },
  { sku: 'CAF-NAR-340', nombre: 'Café Nariño honey 340 g', categoria: 'cafe', precio: 48000, stock: 21, descripcion: 'Origen Buesaco, Nariño. Proceso honey, tueste medio claro. Notas de frutos rojos y miel.', etiquetas: ['grano', 'filtrado', 'afrutado'] },
  { sku: 'CAF-ESP-500', nombre: 'Mezcla Espresso Altura 500 g', categoria: 'cafe', precio: 52000, stock: 14, descripcion: 'Mezcla Huila y Tolima, tueste medio oscuro pensado para espresso y moka. Notas de chocolate y nuez.', etiquetas: ['grano', 'espresso', 'intenso'] },
  { sku: 'CAF-DES-340', nombre: 'Café descafeinado Cauca 340 g', categoria: 'cafe', precio: 46000, stock: 0, descripcion: 'Descafeinado por proceso de caña de azúcar. Tueste medio. Notas de caramelo.', etiquetas: ['grano', 'descafeinado'] },
  { sku: 'MOL-MAN-01', nombre: 'Molino manual Cumbre', categoria: 'molinos', precio: 189000, stock: 9, descripcion: 'Molino manual de muelas cónicas de acero, 40 pasos de molienda, capacidad 25 g.', etiquetas: ['manual', 'viaje'] },
  { sku: 'MOL-ELE-02', nombre: 'Molino eléctrico Páramo', categoria: 'molinos', precio: 640000, stock: 4, descripcion: 'Molino eléctrico de muelas planas de 54 mm, 60 ajustes, apto para filtrado y espresso. 110 V.', etiquetas: ['electrico', 'espresso'] },
  { sku: 'MET-V60-02', nombre: 'Dripper V60 cerámico tamaño 02', categoria: 'metodos', precio: 98000, stock: 17, descripcion: 'Dripper cónico de cerámica para 1 a 4 tazas. Usa filtros cónicos tamaño 02.', etiquetas: ['filtrado', 'v60'] },
  { sku: 'MET-PRE-600', nombre: 'Prensa francesa 600 ml', categoria: 'metodos', precio: 86000, stock: 12, descripcion: 'Prensa de vidrio borosilicato con filtro de acero. No necesita filtros de papel.', etiquetas: ['inmersion'] },
  { sku: 'MET-AER-01', nombre: 'Cafetera de émbolo portátil Aire', categoria: 'metodos', precio: 175000, stock: 6, descripcion: 'Cafetera de inmersión y presión manual, 1 a 3 tazas. Usa microfiltros redondos de papel.', etiquetas: ['viaje', 'inmersion'] },
  { sku: 'MET-MOK-03', nombre: 'Moka italiana 3 tazas', categoria: 'metodos', precio: 112000, stock: 10, descripcion: 'Cafetera moka de aluminio para estufa de gas o eléctrica. No funciona en inducción.', etiquetas: ['estufa', 'intenso'] },
  { sku: 'FIL-V60-100', nombre: 'Filtros cónicos 02 x 100', categoria: 'filtros', precio: 28000, stock: 44, descripcion: 'Cien filtros de papel blanqueado sin cloro, tamaño 02, compatibles con el dripper V60 02.', etiquetas: ['v60', 'papel'] },
  { sku: 'FIL-AER-350', nombre: 'Microfiltros redondos x 350', categoria: 'filtros', precio: 24000, stock: 30, descripcion: 'Microfiltros de papel para la cafetera portátil Aire.', etiquetas: ['papel'] },
  { sku: 'ACC-BAL-01', nombre: 'Balanza con temporizador', categoria: 'accesorios', precio: 135000, stock: 8, descripcion: 'Balanza de 0,1 g de precisión con temporizador, hasta 2 kg. Recargable por USB-C.', etiquetas: ['precision'] },
  { sku: 'ACC-HER-900', nombre: 'Hervidor cuello de cisne 900 ml', categoria: 'accesorios', precio: 210000, stock: 5, descripcion: 'Hervidor de acero para estufa con termómetro en la tapa. Apto para inducción.', etiquetas: ['filtrado', 'estufa'] },
];

const CLIENTES: Customer[] = [
  { id: 'cli_001', nombre: 'Laura Restrepo', telefono: '+57 300 555 0101', ciudad: 'Medellín', desde: '2025-03-14' },
  { id: 'cli_002', nombre: 'Andrés Pardo', telefono: '+57 310 555 0102', ciudad: 'Bogotá', desde: '2026-01-20' },
  { id: 'cli_003', nombre: 'Camila Ospina', telefono: '+57 320 555 0103', ciudad: 'Cali', desde: '2026-10-02' },
];

const PEDIDOS: Order[] = [
  { id: '4816', clienteId: 'cli_001', estado: 'entregado', creado: '2026-11-10T15:02:00-05:00', entregaEstimada: '2026-11-14', entregado: '2026-11-13', items: [{ sku: 'MOL-MAN-01', cantidad: 1, precioUnitario: 189000 }], total: 189000, transportadora: 'Coordinadora', guia: 'CO-8841207' },
  { id: '4819', clienteId: 'cli_002', estado: 'entregado', creado: '2026-11-19T09:40:00-05:00', entregaEstimada: '2026-11-23', entregado: '2026-11-24', items: [{ sku: 'MET-V60-02', cantidad: 1, precioUnitario: 98000 }, { sku: 'FIL-V60-100', cantidad: 2, precioUnitario: 28000 }], total: 154000, transportadora: 'Servientrega', guia: 'SV-2210934' },
  { id: '4821', clienteId: 'cli_001', estado: 'en_transito', creado: '2026-11-27T18:15:00-05:00', entregaEstimada: '2026-12-03', entregado: null, items: [{ sku: 'CAF-HUI-340', cantidad: 2, precioUnitario: 42000 }, { sku: 'FIL-V60-100', cantidad: 1, precioUnitario: 28000 }], total: 112000, transportadora: 'Coordinadora', guia: 'CO-8850016' },
  { id: '4822', clienteId: 'cli_003', estado: 'preparando', creado: '2026-11-30T11:05:00-05:00', entregaEstimada: '2026-12-05', entregado: null, items: [{ sku: 'MOL-ELE-02', cantidad: 1, precioUnitario: 640000 }], total: 640000, transportadora: null, guia: null },
  { id: '4823', clienteId: 'cli_002', estado: 'pendiente_pago', creado: '2026-12-01T08:30:00-05:00', entregaEstimada: null, entregado: null, items: [{ sku: 'CAF-ESP-500', cantidad: 1, precioUnitario: 52000 }], total: 52000, transportadora: null, guia: null },
  { id: '4810', clienteId: 'cli_003', estado: 'cancelado', creado: '2026-10-28T16:20:00-05:00', entregaEstimada: null, entregado: null, items: [{ sku: 'MET-MOK-03', cantidad: 1, precioUnitario: 112000 }], total: 112000, transportadora: null, guia: null },
];

const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export class StoreError extends Error {}

export function createStore() {
  const productos = structuredClone(PRODUCTOS);
  const clientes = structuredClone(CLIENTES);
  const pedidos = structuredClone(PEDIDOS);
  const reembolsos: Refund[] = [];
  /** Registro de efectos secundarios, en orden. Las pruebas lo usan para comprobar qué se ejecutó de verdad. */
  const efectos: Array<{ tipo: 'cancelacion' | 'reembolso'; pedidoId: string; monto?: number }> = [];

  const pedido = (id: string): Order => {
    const p = pedidos.find((x) => x.id === id.replace(/^#/, ''));
    if (!p) throw new StoreError(`No existe el pedido ${id}.`);
    return p;
  };

  return {
    productos,
    clientes,
    pedidos,
    reembolsos,
    efectos,

    /** Búsqueda por palabras en nombre, etiquetas y descripción, ordenada por relevancia. Sin acentos ni mayúsculas. */
    searchProducts(query: string, filtros: { categoria?: Product['categoria']; precioMax?: number; soloConStock?: boolean } = {}): Product[] {
      const terminos = plano(query).split(/\s+/).filter((t) => t.length > 1);
      return productos
        .filter((p) => !filtros.categoria || p.categoria === filtros.categoria)
        .filter((p) => filtros.precioMax === undefined || p.precio <= filtros.precioMax)
        .filter((p) => !filtros.soloConStock || p.stock > 0)
        .map((p) => {
          // Un acierto en el nombre pesa más que uno en etiquetas o categoría, y estos más que la descripción.
          const campos: Array<[string, number]> = [
            [plano(p.nombre), 3],
            [plano(`${p.etiquetas.join(' ')} ${p.categoria}`), 2],
            [plano(p.descripcion), 1],
          ];
          const n = terminos.reduce((s, t) => s + Math.max(0, ...campos.filter(([txt]) => txt.includes(t)).map(([, w]) => w)), 0);
          return { p, n };
        })
        .filter((x) => terminos.length === 0 || x.n > 0)
        .sort((a, b) => b.n - a.n)
        .map((x) => x.p);
    },

    getProduct(sku: string): Product {
      const p = productos.find((x) => x.sku === sku.toUpperCase());
      if (!p) throw new StoreError(`No existe el producto ${sku}.`);
      return p;
    },

    getOrder: pedido,

    listOrders(clienteId: string): Order[] {
      return pedidos.filter((p) => p.clienteId === clienteId);
    },

    getCustomer(id: string): Customer {
      const c = clientes.find((x) => x.id === id);
      if (!c) throw new StoreError(`No existe el cliente ${id}.`);
      return c;
    },

    /** Solo se puede cancelar antes del despacho. */
    cancelOrder(id: string): Order {
      const p = pedido(id);
      if (p.estado !== 'pendiente_pago' && p.estado !== 'preparando') {
        throw new StoreError(`El pedido ${p.id} está en estado "${p.estado}" y ya no se puede cancelar.`);
      }
      p.estado = 'cancelado';
      efectos.push({ tipo: 'cancelacion', pedidoId: p.id });
      return p;
    },

    /** Reembolso total o parcial de un pedido entregado. */
    createRefund(pedidoId: string, monto: number, motivo: string): Refund {
      const p = pedido(pedidoId);
      if (p.estado !== 'entregado') throw new StoreError(`El pedido ${p.id} no está entregado: no admite reembolso.`);
      const yaDevuelto = reembolsos.filter((r) => r.pedidoId === p.id).reduce((s, r) => s + r.monto, 0);
      if (monto <= 0 || monto + yaDevuelto > p.total) {
        throw new StoreError(`Monto inválido. Total del pedido: ${p.total}. Ya reembolsado: ${yaDevuelto}.`);
      }
      const r: Refund = { id: `rb_${String(reembolsos.length + 1).padStart(3, '0')}`, pedidoId: p.id, monto, motivo };
      reembolsos.push(r);
      efectos.push({ tipo: 'reembolso', pedidoId: p.id, monto });
      return r;
    },
  };
}

export type Store = ReturnType<typeof createStore>;
